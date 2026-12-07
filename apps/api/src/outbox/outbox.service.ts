import { BadRequestException, Injectable } from '@nestjs/common';
import { apiError } from '../common/api-error';
import type { BackgroundJob, Prisma } from '../generated/prisma/client';
import { BackgroundJobStatus } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { AI_KIND_LIST, isAiJob } from '../queue/queue-config';
import { RM_LANE } from '../resume-matcher/rm-background';
import type { EnqueueInput } from './outbox.types';

/** The database client, or the one of a transaction the caller is in. */
export type Db = PrismaService | Prisma.TransactionClient;

const ACTIVE = [BackgroundJobStatus.QUEUED, BackgroundJobStatus.RUNNING];

/**
 * Saves background work in PostgreSQL (the BackgroundJob table) instead of starting it in
 * memory, so a restart can't lose it. Pass a transaction client to save the job together with
 * the change that needs it: both are saved, or neither. JobRunnerService runs the jobs.
 */
@Injectable()
export class OutboxService {
  private readonly listeners = new Set<() => void>();

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Saves a job. Returns false when its dedupeKey already belongs to a QUEUED or RUNNING job:
   * then nothing new is saved. With a transaction client, call nudge() after it commits.
   */
  async enqueue(input: EnqueueInput, db: Db = this.prisma): Promise<boolean> {
    await this.checkWaiting(input, db);
    const { count } = await db.backgroundJob.createMany({
      data: [
        {
          kind: input.kind,
          userId: input.userId ?? null,
          payload: input.payload ?? {},
          lane: input.lane ?? null,
          dedupeKey: input.dedupeKey ?? null,
          maxAttempts: input.maxAttempts ?? 3,
          runAt: input.runAt ?? new Date(),
          priority: input.priority ?? 1,
        },
      ],
      skipDuplicates: true,
    });
    // Inside a transaction the job is not visible yet: the caller nudges after it commits.
    if (count > 0 && db === this.prisma) this.nudge();
    return count > 0;
  }

  /**
   * A user may have at most `waitingJobsPerUser` AI jobs waiting (Admin › Limits, default 20).
   * One more is refused with TOO_MANY_JOBS, before anything is saved.
   */
  private async checkWaiting(input: EnqueueInput, db: Db): Promise<void> {
    if (input.userId == null || !isAiJob({ kind: input.kind, lane: input.lane ?? null })) return;
    const settings = await db.appSetting.findUnique({
      where: { id: 1 },
      select: { waitingJobsPerUser: true },
    });
    const max = settings?.waitingJobsPerUser ?? 20;
    const waiting = await db.backgroundJob.count({
      where: {
        userId: input.userId,
        status: BackgroundJobStatus.QUEUED,
        OR: [{ kind: { in: AI_KIND_LIST } }, { lane: RM_LANE }],
      },
    });
    if (waiting >= max) {
      throw apiError(
        BadRequestException,
        'TOO_MANY_JOBS',
        'You have many jobs waiting already. Try again when some are done.',
      );
    }
  }

  /**
   * Adds work to this user's waiting job of this kind, or saves a new job when none waits.
   * `merge` gets the waiting job's payload (null when there is none) and returns the new one.
   */
  async enqueueOrMerge(
    input: EnqueueInput & { userId: number },
    merge: (waiting: Prisma.JsonValue | null) => Prisma.InputJsonValue,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      // Locks the waiting row, so a runner can't claim it while we change it.
      const [waiting] = await tx.$queryRaw<{ id: number; payload: Prisma.JsonValue }[]>`
        SELECT id, payload FROM "BackgroundJob"
        WHERE kind = ${input.kind} AND "userId" = ${input.userId} AND status = 'QUEUED'
        ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED`;
      if (waiting) {
        await tx.backgroundJob.update({
          where: { id: waiting.id },
          data: { payload: merge(waiting.payload) },
          select: { id: true },
        });
      } else {
        await this.enqueue({ ...input, payload: merge(null) }, tx);
      }
    });
    this.nudge();
  }

  /** Which of these keys belong to a QUEUED or RUNNING job. */
  async activeKeys(keys: string[]): Promise<Set<string>> {
    if (keys.length === 0) return new Set();
    const rows = await this.prisma.backgroundJob.findMany({
      where: { dedupeKey: { in: keys }, status: { in: ACTIVE } },
      select: { dedupeKey: true },
    });
    return new Set(rows.map((row) => row.dedupeKey ?? ''));
  }

  /** This user's newest job of this kind, whatever its state. */
  latest(kind: string, userId: number): Promise<BackgroundJob | null> {
    return this.prisma.backgroundJob.findFirst({
      where: { kind, userId },
      orderBy: { id: 'desc' },
    });
  }

  /** Tells the runner in this process to look for work now instead of at its next poll. */
  onEnqueue(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  nudge(): void {
    for (const listener of this.listeners) listener();
  }
}
