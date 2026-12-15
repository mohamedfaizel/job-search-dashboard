import { randomUUID } from 'node:crypto';
import { hostname } from 'node:os';
import type { OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { BackgroundJob, Prisma } from '../generated/prisma/client';
import { BackgroundJobStatus } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { AI_KIND_LIST, permitWaitMs, queueFor } from '../queue/queue-config';
import { errorText, retryDelayMs } from './backoff';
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
/** BullMQ: a worker without this kind's handler offers the job again after this long. */
const OTHER_WORKER_MS = 1_000;

/** How a run ended, for the BullMQ adapter: done, queued again, given up, or taken over. */
export type RunOutcome = 'done' | 'retry' | 'dead' | 'lost';

/** What a job no longer holds once it stops running. */
const released = { lockedBy: null, lockedUntil: null, runningLane: null } as const;

/** A Postgres unique violation: here, another process claimed the same lane first. */
function isUniqueViolation(error: unknown): boolean {
  return String((error as { message?: unknown }).message ?? error).includes('23505');
}

/**
 * Runs the jobs saved by OutboxService. BullMQ tells a worker which row to look at
 * (queue/worker-adapter.service.ts); `claimById` then claims it in Postgres, so two processes
 * never run the same claim. A claim is a lease (lockedBy, lockedUntil) that is renewed while the
 * job runs; when a process dies its leases run out and the sweep here puts the job back in the
 * queue (or gives it up after maxAttempts). So every job runs at least once and can run more
 * than once: handlers must be safe to repeat.
 */
@Injectable()
export class JobRunnerService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(JobRunnerService.name);
  /** Who holds a claim: this host, process and start. */
  readonly workerId = `${hostname()}:${process.pid}:${randomUUID().slice(0, 8)}`;
  private readonly handlers = new Map<string, JobHandler>();
  /** Set by the relay in a worker: how drain() waits for BullMQ to run every job. */
  bullDrain: ((timeoutMs: number) => Promise<void>) | null = null;
  private readonly inFlight = new Set<Promise<unknown>>();
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  private num(name: string, fallback: number): number {
    const value = Number(this.config.get<string>(name));
    return Number.isFinite(value) && value > 0 ? value : fallback;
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

  /** True once this process sweeps for stopped jobs (decided when the app starts). */
  get started(): boolean {
    return this.timer !== null;
  }

  /** True when this process has a handler for this kind. */
  handles(kind: string): boolean {
    return this.handlers.has(kind);
  }

  /** The kinds this process has handlers for. */
  get kinds(): string[] {
    return [...this.handlers.keys()];
  }

  /** Feature modules register the jobs they own when they start. */
  register(kind: string, handler: JobHandler): void {
    if (this.handlers.has(kind)) throw new Error(`Job kind "${kind}" is registered twice`);
    this.handlers.set(kind, handler);
  }

  /** Workers look for jobs whose process stopped: on start, then every 15 seconds. */
  onApplicationBootstrap(): void {
    if (!this.enabled) return;
    this.timer = setInterval(() => {
      this.sweepSoon();
    }, SWEEP_EVERY_MS);
    this.timer.unref();
    this.sweepSoon();
  }

  async onModuleDestroy(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    // Let running jobs finish (they use the database, which closes next); a job still running
    // after this keeps its lease until it runs out, then another process takes it over.
    const wait = new Promise((resolve) => setTimeout(resolve, STOP_WAIT_MS).unref());
    await Promise.race([Promise.allSettled([...this.inFlight]), wait]);
  }

  /** A sweep in the background. Two at once are safe: each expired job is handled once. */
  private sweepSoon(): void {
    this.sweep().catch((error: unknown) => {
      this.logger.warn(`Background job sweep failed: ${errorText(error)}`);
    });
  }

  /** Keeps a running job in `inFlight`, so closing the app waits for it (safe stop). */
  private track<T>(work: Promise<T>): Promise<T> {
    const run = work.finally(() => {
      this.inFlight.delete(run);
    });
    this.inFlight.add(run);
    return run;
  }

  /** Runs a job claimed with claimById (worker-adapter.ts). */
  runClaimed(job: BackgroundJob): Promise<RunOutcome> {
    return this.track(this.execute(job));
  }

  /**
   * Claims one job by id, in one transaction with its per-user permit (C2, C3).
   * Redis only decides which worker hears about a job; this decides which one may run it.
   * - AI jobs: the user is locked (advisory lock per queue and user), their RUNNING AI jobs with
   *   a live lease are counted, and the job is claimed only below `aiLimit`. The permit is the
   *   RUNNING row itself, so it ends with the job, or with its lease after a crash.
   * - The claim is one conditional update (QUEUED and due), with a fresh token in lockedBy that
   *   every later write must match (fencing): a worker that lost its lease can't write.
   * Returns the claimed row, a time to try again (not due, running elsewhere, no permit, lane
   * busy), or null when there is nothing to run (finished, deleted, or not this process's kind).
   */
  async claimById(
    id: number,
    aiLimit: number,
    now = new Date(),
  ): Promise<{ job: BackgroundJob } | { retryAt: Date } | null> {
    const later = (ms: number) => ({ retryAt: new Date(now.getTime() + ms) });
    try {
      return await this.prisma.$transaction(async (tx) => {
        const row = await tx.backgroundJob.findUnique({ where: { id } });
        if (!row) return null;
        // Another worker (a newer version, say) has this kind: let BullMQ offer it again.
        if (!this.handlers.has(row.kind)) return later(OTHER_WORKER_MS);
        if (row.status === BackgroundJobStatus.DONE || row.status === BackgroundJobStatus.DEAD) {
          return null;
        }
        if (row.status === BackgroundJobStatus.RUNNING) {
          // Running elsewhere: wait for its lease. An expired one goes back via the sweep.
          const until = row.lockedUntil?.getTime() ?? 0;
          return { retryAt: new Date(Math.max(until, now.getTime()) + SWEEP_EVERY_MS) };
        }
        if (row.runAt > now) return { retryAt: row.runAt };
        if (row.userId !== null && queueFor(row) === 'ai') {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('jsh:permit:ai'), ${row.userId})`;
          const [counted] = await tx.$queryRaw<{ running: number }[]>`
            SELECT count(*)::int AS running FROM "BackgroundJob"
            WHERE "userId" = ${row.userId} AND status = 'RUNNING' AND kind = ANY(${AI_KIND_LIST})
              AND "lockedUntil" > ${now}`;
          if ((counted?.running ?? 0) >= aiLimit) return later(permitWaitMs());
        }
        const token = `${this.workerId}:${randomUUID().slice(0, 8)}`;
        const until = new Date(now.getTime() + this.leaseMs);
        const [job] = await tx.$queryRaw<BackgroundJob[]>`
          UPDATE "BackgroundJob" AS j
          SET status = 'RUNNING', "lockedBy" = ${token}, "lockedUntil" = ${until},
              attempts = j.attempts + 1, "startedAt" = ${now}, "runningLane" = j.lane,
              "updatedAt" = ${now}
          WHERE j.id = ${id} AND j.status = 'QUEUED' AND j."runAt" <= ${now}
          RETURNING j.*`;
        return job ? { job } : null;
      });
    } catch (error) {
      // Its lane is running another job right now (unique runningLane): try again soon.
      if (isUniqueViolation(error)) return later(permitWaitMs());
      throw error;
    }
  }

  /**
   * Who may change a claimed job: this claim only. `attempts` goes up with every claim, so an
   * old run of this same process (whose lease ran out before the job was claimed again) can't
   * change the new claim either.
   */
  private owner(job: BackgroundJob): Prisma.BackgroundJobWhereInput {
    return {
      id: job.id,
      // The claim's own token (a fresh one per claim, see claimById).
      lockedBy: job.lockedBy ?? this.workerId,
      status: BackgroundJobStatus.RUNNING,
      attempts: job.attempts,
    };
  }

  /** Runs one claimed job to its end: DONE, queued again for a retry, or DEAD. */
  private async execute(job: BackgroundJob): Promise<RunOutcome> {
    const handler = this.handlers.get(job.kind);
    if (!handler) return 'lost';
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
      return await this.finish(job, result);
    } catch (error) {
      clearInterval(renew);
      this.logger.warn(`Job ${job.id} (${job.kind}) failed: ${errorText(error)}`);
      return await this.failed(job, handler, error).catch((e: unknown) => {
        this.logger.warn(`Could not save the failure of job ${job.id}: ${errorText(e)}`);
        return 'lost' as const;
      });
    }
  }

  /**
   * Saves how a run that returned ended: DONE (with a note when part of it failed), or DEAD at
   * once when the handler says trying again won't help. Its onDead doesn't run then: the handler
   * already showed the failure.
   */
  private async finish(job: BackgroundJob, result: JobResult | undefined): Promise<RunOutcome> {
    const now = new Date();
    const failed = result?.status === 'failed';
    const { count } = await this.prisma.backgroundJob.updateMany({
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
    if (count === 0) return 'lost';
    return failed ? 'dead' : 'done';
  }

  private async failed(
    job: BackgroundJob,
    handler: JobHandler,
    error: unknown,
  ): Promise<RunOutcome> {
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
    if (count === 0) return 'lost';
    if (!dead) return 'retry';
    await this.giveUp(job, handler);
    return 'dead';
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
    const expired = await this.prisma.$queryRaw<BackgroundJob[]>`
      UPDATE "BackgroundJob"
      SET status = CASE WHEN attempts >= "maxAttempts" THEN 'DEAD'::"BackgroundJobStatus"
                        ELSE 'QUEUED'::"BackgroundJobStatus" END,
          "dedupeKey" = CASE WHEN attempts >= "maxAttempts" THEN NULL ELSE "dedupeKey" END,
          "finishedAt" = CASE WHEN attempts >= "maxAttempts" THEN ${now}::timestamp ELSE NULL END,
          "runAt" = ${new Date()}, "lockedBy" = NULL, "lockedUntil" = NULL, "runningLane" = NULL,
          "publishedAt" = NULL,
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

  /** For tests and scripts: waits until BullMQ has run every due job (workers only). */
  async drain(timeoutMs = 60_000): Promise<void> {
    if (!this.bullDrain) throw new Error('This process runs no BullMQ workers');
    return this.bullDrain(timeoutMs);
  }
}
