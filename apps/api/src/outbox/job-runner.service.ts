import { randomUUID } from 'node:crypto';
import { hostname } from 'node:os';
import type { OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { BackgroundJob, Prisma } from '../generated/prisma/client';
import { BackgroundJobStatus } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { errorText, retryDelayMs } from './backoff';
import { OutboxService } from './outbox.service';
import type { JobContext, JobHandler, JobResult } from './outbox.types';
import { PermanentJobError } from './outbox.types';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Finished jobs are kept this long (to show the last run), given-up ones a bit longer. */
const KEEP_DONE_MS = 7 * DAY_MS;
const KEEP_DEAD_MS = 30 * DAY_MS;
/** How often the expired-lease check runs (it also runs on start). */
const SWEEP_EVERY_MS = 15_000;
/** How long closing the app waits for running jobs before it lets them go. */
const STOP_WAIT_MS = 30_000;
const LEASE_LOST = 'The process running it stopped (its lease ran out).';
/** An onDead that has not finished after this long (its process stopped) is run again. */
const DEAD_RETRY_MS = 2 * 60 * 1000;
/** What a job no longer holds once it stops running. */
const released = { lockedBy: null, lockedUntil: null, runningLane: null } as const;

/** A Postgres unique violation: here, another process claimed the same lane first. */
function isUniqueViolation(error: unknown): boolean {
  return String((error as { message?: unknown }).message ?? error).includes('23505');
}

/**
 * Runs the jobs saved by OutboxService. Each process polls for QUEUED jobs whose kind it has a
 * handler for and claims them one by one with `FOR UPDATE SKIP LOCKED`, so two processes never
 * claim the same job. A claim is a lease (lockedBy, lockedUntil) that is renewed while the job
 * runs; when a process dies its leases run out and any process puts the job back in the queue
 * (or gives it up after maxAttempts). So every job runs at least once and can run more than
 * once: handlers must be safe to repeat.
 */
@Injectable()
export class JobRunnerService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(JobRunnerService.name);
  /** Who holds a claim: this host, process and start. */
  readonly workerId = `${hostname()}:${process.pid}:${randomUUID().slice(0, 8)}`;
  private readonly handlers = new Map<string, JobHandler>();
  private readonly inFlight = new Set<Promise<void>>();
  private timer: NodeJS.Timeout | null = null;
  private stopListening: (() => void) | null = null;
  private polling = false;
  private pollAgain = false;
  private stopped = false;
  private lastSweep = 0;

  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly config: ConfigService,
  ) {}

  private num(name: string, fallback: number): number {
    const value = Number(this.config.get<string>(name));
    return Number.isFinite(value) && value > 0 ? value : fallback;
  }

  /** Jobs this process runs at the same time. */
  get concurrency(): number {
    return this.num('OUTBOX_CONCURRENCY', 2);
  }

  get leaseMs(): number {
    return this.num('OUTBOX_LEASE_MS', 5 * 60 * 1000);
  }

  private get retryMs(): number {
    return this.num('OUTBOX_RETRY_MS', 30_000);
  }

  /**
   * Runs jobs unless switched off (OUTBOX_RUNNER_ENABLED=false) or this is an API-only process
   * (RUN_MODE=api): an API process saves jobs, and workers run them.
   */
  get enabled(): boolean {
    if (this.config.get<string>('OUTBOX_RUNNER_ENABLED') === 'false') return false;
    return this.config.get<string>('RUN_MODE')?.trim().toLowerCase() !== 'api';
  }

  /** True once this process polls for jobs (decided when the app starts, see `enabled`). */
  get started(): boolean {
    return this.timer !== null;
  }

  /** Feature modules register the jobs they own when they start. */
  register(kind: string, handler: JobHandler): void {
    if (this.handlers.has(kind)) throw new Error(`Job kind "${kind}" is registered twice`);
    this.handlers.set(kind, handler);
  }

  onApplicationBootstrap(): void {
    if (!this.enabled) return;
    this.stopListening = this.outbox.onEnqueue(() => {
      this.nudge();
    });
    this.timer = setInterval(
      () => {
        this.nudge();
      },
      this.num('OUTBOX_POLL_MS', 2_000),
    );
    this.timer.unref();
    this.nudge();
  }

  async onModuleDestroy(): Promise<void> {
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
    this.stopListening?.();
    // Let running jobs finish (they use the database, which closes next); a job still running
    // after this keeps its lease until it runs out, then another process takes it over.
    const wait = new Promise((resolve) => setTimeout(resolve, STOP_WAIT_MS).unref());
    await Promise.race([Promise.allSettled([...this.inFlight]), wait]);
  }

  /** Looks for work now. Safe to call any time: a poll that is running looks again after. */
  nudge(): void {
    if (this.stopped) return;
    if (this.polling) {
      this.pollAgain = true;
      return;
    }
    void this.poll();
  }

  private async poll(): Promise<void> {
    this.polling = true;
    try {
      do {
        this.pollAgain = false;
        if (Date.now() - this.lastSweep >= SWEEP_EVERY_MS) await this.sweep();
        while (!this.stopped && this.inFlight.size < this.concurrency) {
          const job = await this.claim();
          if (!job) break;
          this.start(job);
        }
      } while (this.wantsAnotherPoll());
    } catch (error) {
      this.logger.warn(`Background job poll failed: ${errorText(error)}`);
    } finally {
      this.polling = false;
    }
  }

  /** A nudge came in while this poll ran (set by nudge(), so read it fresh). */
  private wantsAnotherPoll(): boolean {
    return this.pollAgain && !this.stopped;
  }

  private start(job: BackgroundJob): void {
    const run = this.execute(job).finally(() => {
      this.inFlight.delete(run);
      this.nudge();
    });
    this.inFlight.add(run);
  }

  /**
   * Claims the next QUEUED job that is due, whose kind this process runs and whose lane is free.
   * Returns null when there is none. Two processes never get the same job.
   */
  async claim(now = new Date()): Promise<BackgroundJob | null> {
    const kinds = [...this.handlers.keys()];
    if (kinds.length === 0) return null;
    const until = new Date(now.getTime() + this.leaseMs);
    // A lane taken by another claim at the same moment fails the unique runningLane index;
    // that lane is busy now, so the next try skips it.
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const [job] = await this.prisma.$queryRaw<BackgroundJob[]>`
          UPDATE "BackgroundJob" AS j
          SET status = 'RUNNING', "lockedBy" = ${this.workerId}, "lockedUntil" = ${until},
              attempts = j.attempts + 1, "startedAt" = ${now}, "runningLane" = j.lane,
              "updatedAt" = ${now}
          WHERE j.id = (
            SELECT q.id FROM "BackgroundJob" AS q
            WHERE q.status = 'QUEUED' AND q."runAt" <= ${now} AND q.kind = ANY(${kinds})
              AND (q.lane IS NULL
                   OR NOT EXISTS (SELECT 1 FROM "BackgroundJob" AS r WHERE r."runningLane" = q.lane))
            ORDER BY q."runAt", q.id
            LIMIT 1
            FOR UPDATE SKIP LOCKED
          )
          RETURNING j.*`;
        return job ?? null;
      } catch (error) {
        if (!isUniqueViolation(error)) throw error;
      }
    }
    return null;
  }

  /**
   * Who may change a claimed job: this claim only. `attempts` goes up with every claim, so an
   * old run of this same process (whose lease ran out before the job was claimed again) can't
   * change the new claim either.
   */
  private owner(job: BackgroundJob): Prisma.BackgroundJobWhereInput {
    return {
      id: job.id,
      lockedBy: this.workerId,
      status: BackgroundJobStatus.RUNNING,
      attempts: job.attempts,
    };
  }

  /** Runs one claimed job to its end: DONE, queued again for a retry, or DEAD. */
  private async execute(job: BackgroundJob): Promise<void> {
    const handler = this.handlers.get(job.kind);
    if (!handler) return;
    const owner = this.owner(job);
    const state = { owned: true };
    const renew = setInterval(() => {
      void this.prisma.backgroundJob
        .updateMany({
          where: owner,
          data: { lockedUntil: new Date(Date.now() + this.leaseMs) },
        })
        .then(({ count }) => {
          if (count === 0) state.owned = false;
        })
        .catch((error: unknown) => {
          this.logger.warn(`Could not renew job ${job.id}: ${errorText(error)}`);
        });
    }, this.leaseMs / 3);
    renew.unref();
    const ctx: JobContext = {
      stillOwned: () => state.owned,
      progress: async (progress: Prisma.InputJsonValue) => {
        if (!state.owned) return;
        await this.prisma.backgroundJob.updateMany({ where: owner, data: { progress } });
      },
      checkpoint: async (checkpoint: Prisma.InputJsonValue) => {
        if (!state.owned) return false;
        const { count } = await this.prisma.backgroundJob.updateMany({
          where: owner,
          data: { checkpoint },
        });
        if (count === 0) state.owned = false;
        return count > 0;
      },
    };
    try {
      const result = await handler.run(job, ctx);
      clearInterval(renew);
      await this.finish(job, result);
    } catch (error) {
      clearInterval(renew);
      this.logger.warn(`Job ${job.id} (${job.kind}) failed: ${errorText(error)}`);
      await this.failed(job, handler, error).catch((e: unknown) => {
        this.logger.warn(`Could not save the failure of job ${job.id}: ${errorText(e)}`);
      });
    }
  }

  /**
   * Saves how a run that returned ended: DONE (with a note when part of it failed), or DEAD at
   * once when the handler says trying again won't help. Its onDead doesn't run then: the handler
   * already showed the failure.
   */
  private async finish(job: BackgroundJob, result: JobResult | undefined): Promise<void> {
    const now = new Date();
    const failed = result?.status === 'failed';
    await this.prisma.backgroundJob.updateMany({
      where: this.owner(job),
      data: {
        status: failed ? BackgroundJobStatus.DEAD : BackgroundJobStatus.DONE,
        finishedAt: now,
        lastError: result ? errorText(failed ? result.error : result.note) : null,
        dedupeKey: null,
        ...released,
        ...(failed ? { deadHandledAt: now } : {}),
      },
    });
  }

  private async failed(job: BackgroundJob, handler: JobHandler, error: unknown): Promise<void> {
    const now = new Date();
    const owner = this.owner(job);
    const dead = job.attempts >= job.maxAttempts || error instanceof PermanentJobError;
    const { count } = await this.prisma.backgroundJob.updateMany({
      where: owner,
      data: dead
        ? {
            status: BackgroundJobStatus.DEAD,
            finishedAt: now,
            lastError: errorText(error),
            ...released,
            dedupeKey: null,
          }
        : {
            status: BackgroundJobStatus.QUEUED,
            runAt: new Date(now.getTime() + retryDelayMs(job.attempts, this.retryMs)),
            lastError: errorText(error),
            ...released,
          },
    });
    if (dead && count > 0) await this.giveUp(job, handler);
  }

  /**
   * Runs the handler's onDead, then marks it done. When this process stops (or onDead fails)
   * before that, the sweep runs it again later: so onDead runs at least once.
   */
  private async giveUp(job: BackgroundJob, handler: JobHandler | undefined): Promise<void> {
    if (!handler) return;
    try {
      await handler.onDead?.(job);
      await this.prisma.backgroundJob.updateMany({
        where: { id: job.id, status: BackgroundJobStatus.DEAD, deadHandledAt: null },
        data: { deadHandledAt: new Date() },
      });
    } catch (error) {
      this.logger.warn(`onDead of job ${job.id} (${job.kind}) failed: ${errorText(error)}`);
    }
  }

  /**
   * DEAD jobs whose onDead didn't finish (its process stopped in the middle) and that this
   * process can handle. Each is taken by one process: taking it moves finishedAt to now, so
   * another sweep waits DEAD_RETRY_MS again before it tries.
   */
  private async unfinishedDead(now: Date): Promise<BackgroundJob[]> {
    const kinds = [...this.handlers.keys()];
    if (kinds.length === 0) return [];
    return this.prisma.$queryRaw<BackgroundJob[]>`
      UPDATE "BackgroundJob" SET "finishedAt" = ${now}, "updatedAt" = ${now}
      WHERE id IN (
        SELECT id FROM "BackgroundJob"
        WHERE status = 'DEAD' AND "deadHandledAt" IS NULL AND kind = ANY(${kinds})
          AND "finishedAt" < ${new Date(now.getTime() - DEAD_RETRY_MS)}
        FOR UPDATE SKIP LOCKED
      )
      RETURNING *`;
  }

  /**
   * Puts RUNNING jobs whose lease ran out back in the queue (the process running them stopped),
   * or gives them up after maxAttempts, and deletes old finished jobs. Any process may run it;
   * each expired job is handled once. Returns how many expired jobs it found.
   */
  async sweep(now = new Date()): Promise<number> {
    this.lastSweep = Date.now();
    const expired = await this.prisma.$queryRaw<BackgroundJob[]>`
      UPDATE "BackgroundJob"
      SET status = CASE WHEN attempts >= "maxAttempts" THEN 'DEAD'::"BackgroundJobStatus"
                        ELSE 'QUEUED'::"BackgroundJobStatus" END,
          "dedupeKey" = CASE WHEN attempts >= "maxAttempts" THEN NULL ELSE "dedupeKey" END,
          "finishedAt" = CASE WHEN attempts >= "maxAttempts" THEN ${now}::timestamp ELSE NULL END,
          "runAt" = ${new Date()}, "lockedBy" = NULL, "lockedUntil" = NULL, "runningLane" = NULL,
          "lastError" = ${LEASE_LOST}, "updatedAt" = ${now}
      WHERE status = 'RUNNING' AND "lockedUntil" < ${now}
      RETURNING *`;
    for (const job of expired) {
      if (job.status === BackgroundJobStatus.DEAD)
        await this.giveUp(job, this.handlers.get(job.kind));
    }
    for (const job of await this.unfinishedDead(now)) {
      await this.giveUp(job, this.handlers.get(job.kind));
    }
    await this.prisma.backgroundJob.deleteMany({
      where: {
        OR: [
          {
            status: BackgroundJobStatus.DONE,
            finishedAt: { lt: new Date(now.getTime() - KEEP_DONE_MS) },
          },
          {
            status: BackgroundJobStatus.DEAD,
            finishedAt: { lt: new Date(now.getTime() - KEEP_DEAD_MS) },
          },
        ],
      },
    });
    return expired.length;
  }

  /** For tests and scripts: runs jobs until none is due and none is running. */
  async drain(timeoutMs = 60_000): Promise<void> {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      while (this.inFlight.size < this.concurrency) {
        const job = await this.claim();
        if (!job) break;
        this.start(job);
      }
      if (this.inFlight.size === 0) {
        // A poll may be claiming a job right now (its claim hides the job from ours).
        if (!this.polling) return;
        await new Promise((resolve) => setTimeout(resolve, 10));
        continue;
      }
      await Promise.race([...this.inFlight]);
    }
    throw new Error('Background jobs did not finish in time');
  }
}
