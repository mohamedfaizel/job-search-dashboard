import { Injectable } from '@nestjs/common';
import { BackgroundJobStatus } from '../generated/prisma/client';
import { JobRunnerService } from '../outbox/job-runner.service';
import { PrismaService } from '../prisma/prisma.service';
import { OutboxRelay } from './relay.service';
import { SchedulesService } from './schedules.service';

export interface RecoveryReport {
  /** RUNNING rows whose lease had run out, put back in the queue (or given up). */
  expired: number;
  /** QUEUED rows handed to BullMQ, delayed ones with their remaining wait. */
  published: number;
  /** RUNNING rows with a live lease: left alone, their worker finishes them. */
  stillRunning: number;
  /** Timed tasks installed as BullMQ job schedulers. */
  schedulers: number;
}

/**
 * queue:rebuild (see queue-cli.ts). Postgres holds every job, so BullMQ can
 * always be filled again from it: expired leases go back to QUEUED, then every QUEUED row is
 * published again. A row BullMQ already holds keeps its one copy (same job id), and a copy of a
 * finished row is ignored by the worker, which checks the row first. So a rebuild adds no extra
 * runs; jobs still run at least once, as always.
 */
@Injectable()
export class QueueRecovery {
  constructor(
    private readonly prisma: PrismaService,
    private readonly runner: JobRunnerService,
    private readonly relay: OutboxRelay,
    private readonly schedules: SchedulesService,
  ) {}

  async republishAll(now = new Date()): Promise<RecoveryReport> {
    const expired = await this.runner.sweep(now);
    await this.prisma.backgroundJob.updateMany({
      where: { status: BackgroundJobStatus.QUEUED },
      data: { publishedAt: null },
    });
    const published = await this.relay.publishAll(now);
    await this.schedules.upsertAll();
    const [stillRunning, schedulers] = await Promise.all([
      this.prisma.backgroundJob.count({ where: { status: BackgroundJobStatus.RUNNING } }),
      Promise.resolve(this.schedules.timers().length),
    ]);
    return { expired, published, stillRunning, schedulers };
  }
}
