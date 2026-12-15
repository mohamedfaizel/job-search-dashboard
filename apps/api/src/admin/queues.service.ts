import { Injectable, NotFoundException } from '@nestjs/common';
import { apiError } from '../common/api-error';
import { LimitsRedis } from '../common/limits/limits-redis';
import { BackgroundJobStatus } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { QueueName } from '../queue/queue-config';
import { QUEUE_NAMES, queueFor } from '../queue/queue-config';
import type { AdminQueuesModel, FailedJobModel, QueueCountsModel } from './queues.model';

const DAY_MS = 24 * 60 * 60 * 1000;
/** No heartbeat for this long: the workers are shown as stopped. */
export const BEAT_ALARM_MS = 60_000;
/** A due job waiting this long: the queue is shown as stuck. */
export const LAG_ALARM_S = 5 * 60;
const FAILED_SHOWN = 20;

type Bucket = 'waiting' | 'running' | 'delayed' | 'failed';

/** The first upper-case code in an error text ("TOO_MANY_PAGES: …"), or ERROR. */
export function errorCode(lastError: string | null): string {
  return /\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+\b/.exec(lastError ?? '')?.[0] ?? 'ERROR';
}

/**
 * Admin › Queues. Counts come from Postgres, which holds every job under either driver, so the
 * page works before, during and after the switch to BullMQ. Counts and job types only: no
 * payloads, user ids or names.
 */
@Injectable()
export class QueuesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: LimitsRedis,
  ) {}

  async queues(now = new Date()): Promise<AdminQueuesModel> {
    const [counts, failed, oldest, beats, health] = await Promise.all([
      this.counts(now),
      this.failedJobs(now),
      this.prisma.backgroundJob.findFirst({
        where: { status: BackgroundJobStatus.QUEUED, runAt: { lte: now } },
        orderBy: { runAt: 'asc' },
        select: { runAt: true },
      }),
      this.redis.beats(now.getTime() - BEAT_ALARM_MS),
      this.redis.health(),
    ]);
    const lagSeconds = oldest
      ? Math.max(0, Math.floor((now.getTime() - oldest.runAt.getTime()) / 1000))
      : 0;
    const workers = beats?.workers ?? 0;
    return {
      // Only BullMQ is left (the Postgres queue was retired); the screen still shows it.
      driver: 'bullmq',
      redisOk: health.ok,
      redisMemory: health.memoryPercent,
      lagSeconds,
      workers,
      lastBeatAt: beats?.lastAt ? new Date(beats.lastAt) : null,
      alarm: workers === 0 || lagSeconds > LAG_ALARM_S,
      queues: counts,
      failed,
    };
  }

  /** Puts a given-up job back in the queue, as new: it runs again from the start. */
  async retry(id: number): Promise<boolean> {
    const { count } = await this.prisma.backgroundJob.updateMany({
      where: { id, status: BackgroundJobStatus.DEAD },
      data: {
        status: BackgroundJobStatus.QUEUED,
        runAt: new Date(),
        attempts: 0,
        lastError: null,
        finishedAt: null,
        deadHandledAt: null,
        publishedAt: null,
      },
    });
    if (count === 0) throw notFound(id);
    return true;
  }

  /** Deletes a given-up job. */
  async remove(id: number): Promise<boolean> {
    const { count } = await this.prisma.backgroundJob.deleteMany({
      where: { id, status: BackgroundJobStatus.DEAD },
    });
    if (count === 0) throw notFound(id);
    return true;
  }

  private async counts(now: Date): Promise<QueueCountsModel[]> {
    const rows = await this.prisma.$queryRaw<
      { kind: string; lane: string | null; bucket: Bucket; n: number }[]
    >`
      SELECT kind, lane,
        CASE WHEN status = 'RUNNING' THEN 'running'
             WHEN status = 'DEAD' THEN 'failed'
             WHEN "runAt" > ${now} THEN 'delayed'
             ELSE 'waiting' END AS bucket,
        count(*)::int AS n
      FROM "BackgroundJob"
      WHERE status IN ('QUEUED', 'RUNNING')
         OR (status = 'DEAD' AND "finishedAt" > ${new Date(now.getTime() - DAY_MS)})
      GROUP BY 1, 2, 3`;
    const table = Object.fromEntries(
      QUEUE_NAMES.map((queue) => [queue, { queue, waiting: 0, running: 0, delayed: 0, failed: 0 }]),
    ) as Record<QueueName, QueueCountsModel>;
    for (const row of rows) table[queueFor(row)][row.bucket] += row.n;
    return QUEUE_NAMES.map((queue) => table[queue]);
  }

  private async failedJobs(now: Date): Promise<FailedJobModel[]> {
    const rows = await this.prisma.backgroundJob.findMany({
      where: {
        status: BackgroundJobStatus.DEAD,
        finishedAt: { gt: new Date(now.getTime() - DAY_MS) },
      },
      orderBy: { finishedAt: 'desc' },
      take: FAILED_SHOWN,
      select: {
        id: true,
        kind: true,
        lane: true,
        lastError: true,
        finishedAt: true,
        updatedAt: true,
      },
    });
    return rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      queue: queueFor(row),
      code: errorCode(row.lastError),
      failedAt: row.finishedAt ?? row.updatedAt,
    }));
  }
}

function notFound(id: number) {
  return apiError(NotFoundException, 'JOB_NOT_FOUND', `No given-up job ${String(id)}`, { id });
}
