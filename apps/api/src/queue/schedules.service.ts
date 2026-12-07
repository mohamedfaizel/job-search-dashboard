import type { OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { Injectable, Logger } from '@nestjs/common';
import { DiscoveryService, MetadataScanner, Reflector } from '@nestjs/core';
import { errorText } from '../outbox/backoff';
import { JobRunnerService } from '../outbox/job-runner.service';
import { OutboxService } from '../outbox/outbox.service';
import { runsBackground, resolveRunMode } from '../run-mode';
import { FAN_OUT_PREFIX } from './queue-config';
import { QueueRegistry } from './queue-registry.service';

/** The metadata @Cron() from @nestjs/schedule puts on a method. */
const CRON_OPTIONS = 'SCHEDULE_CRON_OPTIONS';
/** BullMQ job name of a scheduler tick (see worker-adapter.ts). */
const TICK = 'schedule-tick';
const HOUR_S = 60 * 60;
const INSTALL_RETRY_MS = 30_000;

/**
 * A timed task that runs one small job per user instead of one long loop. `users` lists who
 * needs it now; `run` does one user's part. Each user's job has a dedupe key per period, so a
 * tick that fires twice still makes one job per user.
 */
export interface FanOut {
  /** The @Cron method it replaces with BullMQ, as "ClassName.method". */
  cron: string;
  /** Job kind of the per-user jobs; starts with "fan-out:" (sync queue). */
  kind: string;
  users: () => Promise<number[]>;
  run: (userId: number) => Promise<void>;
}

/**
 * QUEUE_DRIVER=bullmq: the @Cron timers become BullMQ job schedulers on the system queue. A
 * scheduler makes one job per period for the whole cluster, so with 3 workers each task still
 * runs once. The tasks are found from their @Cron decorators, so their code doesn't change.
 * With the Postgres driver nothing here runs: @nestjs/schedule fires the @Cron methods and
 * CronLockService keeps them to one process.
 */
@Injectable()
export class SchedulesService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly log = new Logger('Schedules');
  private readonly targets = new Map<string, () => Promise<unknown>>();
  private readonly fanOuts = new Map<string, FanOut>();
  private retry: NodeJS.Timeout | null = null;
  private stopped = false;

  constructor(
    private readonly discovery: DiscoveryService,
    private readonly scanner: MetadataScanner,
    private readonly reflector: Reflector,
    private readonly registry: QueueRegistry,
    private readonly outbox: OutboxService,
    private readonly runner: JobRunnerService,
  ) {}

  /** Called by a feature module when it starts. Registers the per-user job with both drivers. */
  fanOut(def: FanOut): void {
    if (!def.kind.startsWith(FAN_OUT_PREFIX))
      throw new Error(`${def.kind} must start with ${FAN_OUT_PREFIX}`);
    this.fanOuts.set(def.cron, def);
    this.runner.register(def.kind, {
      run: async (job) => {
        if (job.userId !== null) await def.run(job.userId);
        return undefined;
      },
    });
  }

  /** The @Cron methods of every provider, as "ClassName.method" with their cron pattern. */
  timers(): {
    name: string;
    pattern: string;
    timeZone?: string | undefined;
    call: () => Promise<unknown>;
  }[] {
    const found: ReturnType<SchedulesService['timers']> = [];
    for (const wrapper of this.discovery.getProviders()) {
      const instance: unknown = wrapper.instance;
      if (!instance || typeof instance !== 'object') continue;
      const proto = Object.getPrototypeOf(instance) as object;
      for (const method of this.scanner.getAllMethodNames(proto)) {
        const fn = (instance as Record<string, unknown>)[method];
        if (typeof fn !== 'function') continue;
        const options = this.reflector.get<{ cronTime?: unknown; timeZone?: string } | undefined>(
          CRON_OPTIONS,
          fn as () => unknown,
        );
        if (typeof options?.cronTime !== 'string') continue;
        found.push({
          name: `${instance.constructor.name}.${method}`,
          pattern: options.cronTime,
          timeZone: options.timeZone,
          call: () => (fn as () => Promise<unknown>).call(instance),
        });
      }
    }
    return found;
  }

  onApplicationBootstrap(): void {
    if (this.registry.driver !== 'bullmq' || !runsBackground(resolveRunMode())) return;
    void this.install();
  }

  /**
   * Adds or updates one job scheduler per timer. In the background, so a start never waits for
   * Redis: when Redis is down it tries again every 30 seconds.
   */
  private async install(): Promise<void> {
    try {
      await this.upsertAll();
    } catch (error) {
      this.log.warn(`Could not set up the timed tasks yet: ${errorText(error)}`);
      if (!this.stopped) {
        this.retry = setTimeout(() => {
          void this.install();
        }, INSTALL_RETRY_MS);
        this.retry.unref();
      }
    }
  }

  onModuleDestroy(): void {
    this.stopped = true;
    if (this.retry) clearTimeout(this.retry);
  }

  /** Adds or updates every timer's scheduler, and removes ones whose timer is gone. */
  async upsertAll(): Promise<void> {
    const system = this.registry.queue('system');
    const names = new Set<string>();
    for (const timer of this.timers()) {
      this.targets.set(timer.name, timer.call);
      names.add(timer.name);
      await system.upsertJobScheduler(
        timer.name,
        { pattern: timer.pattern, ...(timer.timeZone ? { tz: timer.timeZone } : {}) },
        {
          name: TICK,
          data: { target: timer.name },
          opts: { removeOnComplete: { age: 24 * HOUR_S }, removeOnFail: { age: 7 * 24 * HOUR_S } },
        },
      );
    }
    // A timer removed from the code stops here too.
    for (const scheduler of await system.getJobSchedulers()) {
      if (scheduler.key && !names.has(scheduler.key))
        await system.removeJobScheduler(scheduler.key);
    }
  }

  /** One tick of a timer (worker-adapter.ts): runs it, or queues its per-user jobs. */
  async fire(target: string, firedAt: number): Promise<void> {
    const fanOut = this.fanOuts.get(target);
    if (fanOut) {
      const period = new Date(firedAt).toISOString().slice(0, 16);
      for (const userId of await fanOut.users()) {
        await this.outbox.enqueue({
          kind: fanOut.kind,
          userId,
          dedupeKey: `${fanOut.kind}:${String(userId)}:${period}`,
          priority: 10,
        });
      }
      return;
    }
    const call = this.targets.get(target);
    if (!call) return;
    try {
      await call();
    } catch (error) {
      this.log.warn(`Timed task ${target} failed: ${errorText(error)}`);
    }
  }
}
