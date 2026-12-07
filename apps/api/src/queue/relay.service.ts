import type { OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { errorText } from '../outbox/backoff';
import { JobRunnerService } from '../outbox/job-runner.service';
import { OutboxService } from '../outbox/outbox.service';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import type { QueueName } from './queue-config';
import { AI_KIND_LIST, bullJobId, queueFor } from './queue-config';
import type { PublishRow } from './queue-registry.service';
import { QueueRegistry } from './queue-registry.service';

/** Rows published at most this many at a time. */
const BATCH = 100;
/** A published row still QUEUED this long after it was due is checked and published again. */
const STALE_MS = 5 * 60_000;

interface Unpublished {
  id: number;
  kind: string;
  lane: string | null;
  userId: number | null;
  runAt: Date;
  priority: number;
}

/**
 * The outbox relay (QUEUE_DRIVER=bullmq, in workers): moves saved jobs from Postgres to BullMQ.
 * It takes unpublished rows with FOR UPDATE SKIP LOCKED, adds each to its queue as bj-<row id>,
 * then marks them published. A crash between those two steps only means the next relay adds
 * the same id again, which BullMQ ignores: one job. Users already at their AI limit are skipped
 * until a permit frees up, so one user's 50 kits never fill the queue ahead of everyone else.
 */
@Injectable()
export class OutboxRelay implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly log = new Logger('OutboxRelay');
  private timer: NodeJS.Timeout | null = null;
  private stopListening: (() => void) | null = null;
  private running: Promise<number> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: QueueRegistry,
    private readonly runner: JobRunnerService,
    private readonly outbox: OutboxService,
    private readonly settings: SettingsService,
    private readonly config: ConfigService,
  ) {}

  onApplicationBootstrap(): void {
    if (this.registry.driver !== 'bullmq' || !this.runner.enabled) return;
    this.runner.bullDrain = (timeoutMs) => this.drain(timeoutMs);
    this.stopListening = this.outbox.onEnqueue(() => {
      void this.publishNow();
    });
    const every = Number(this.config.get<string>('OUTBOX_POLL_MS')) || 2_000;
    this.timer = setInterval(() => {
      void this.publishNow();
    }, every);
    this.timer.unref();
    void this.publishNow();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    this.stopListening?.();
  }

  /** Publishes what is waiting now. Never throws; a call while one runs joins that one. */
  publishNow(): Promise<number> {
    this.running ??= this.publishAll()
      .catch((error: unknown) => {
        this.log.warn(`Publishing jobs failed (Redis down?): ${errorText(error)}`);
        return 0;
      })
      .finally(() => {
        this.running = null;
      });
    return this.running;
  }

  /** Publishes every unpublished QUEUED row now. Throws when Redis fails (publishNow() catches). */
  async publishAll(now = new Date()): Promise<number> {
    // Published but still waiting long after it was due: maybe Redis lost it. Publish again;
    // a copy BullMQ still holds is left alone.
    await this.prisma.$executeRaw`
      UPDATE "BackgroundJob" SET "publishedAt" = NULL
      WHERE status = 'QUEUED' AND "publishedAt" IS NOT NULL
        AND "runAt" < ${new Date(now.getTime() - STALE_MS)}`;
    let total = 0;
    for (;;) {
      const published = await this.publishBatch(now);
      total += published;
      if (published < BATCH) return total;
    }
  }

  private async publishBatch(now: Date): Promise<number> {
    const limit = (await this.settings.get()).aiRunningPerUser;
    const full = [...(await this.fullUsers(limit, now))];
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Unpublished[]>`
        SELECT id, kind, lane, "userId", "runAt", priority FROM "BackgroundJob"
        WHERE status = 'QUEUED' AND "publishedAt" IS NULL
          AND NOT (kind = ANY(${AI_KIND_LIST}) AND "userId" = ANY(${full}))
        ORDER BY id LIMIT ${BATCH} FOR UPDATE SKIP LOCKED`;
      const byQueue = new Map<QueueName, number[]>();
      for (const row of rows) {
        const queue = queueFor(row);
        await this.registry.publish(queue, row, now.getTime());
        byQueue.set(queue, [...(byQueue.get(queue) ?? []), row.id]);
      }
      for (const [queue, ids] of byQueue) {
        await tx.backgroundJob.updateMany({
          where: { id: { in: ids } },
          data: { publishedAt: now, queue },
        });
      }
      return rows.length;
    });
  }

  /** Users whose running AI jobs already use every permit. */
  private async fullUsers(limit: number, now: Date): Promise<Set<number>> {
    const rows = await this.prisma.$queryRaw<{ userId: number }[]>`
      SELECT "userId" FROM "BackgroundJob"
      WHERE status = 'RUNNING' AND kind = ANY(${AI_KIND_LIST}) AND "lockedUntil" > ${now}
        AND "userId" IS NOT NULL
      GROUP BY "userId" HAVING count(*) >= ${limit}`;
    return new Set(rows.map((r) => r.userId));
  }

  /**
   * For tests and scripts (runner.drain()): publishes, makes due delayed jobs run now, and
   * waits until no due job of this process's kinds is waiting or running here.
   */
  async drain(timeoutMs: number): Promise<void> {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      await this.publishNow();
      const now = new Date();
      const due = await this.prisma.backgroundJob.findMany({
        where: {
          kind: { in: this.runner.kinds },
          OR: [
            { status: 'QUEUED', runAt: { lte: now } },
            { status: 'RUNNING', lockedBy: { startsWith: `${this.runner.workerId}:` } },
          ],
        },
        select: { id: true, status: true, queue: true, kind: true, runAt: true, priority: true },
      });
      if (due.length === 0) return;
      for (const row of due) {
        if (row.status === 'QUEUED' && row.queue) await this.runNow(row.queue as QueueName, row);
      }
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    throw new Error('Background jobs did not finish in time');
  }

  /** drain(): a due row runs now, whether BullMQ holds it delayed, finished or not at all. */
  private async runNow(queue: QueueName, row: PublishRow): Promise<void> {
    const job = await this.registry.queue(queue).getJob(bullJobId(row.id));
    const state = job ? await job.getState() : 'missing';
    if (state === 'delayed') await job?.promote().catch(() => undefined);
    else if (state === 'missing' || state === 'completed' || state === 'failed') {
      await this.registry.publish(queue, { ...row, runAt: new Date(0) });
    }
  }
}
