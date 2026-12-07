import type { OnApplicationBootstrap } from '@nestjs/common';
import { Injectable } from '@nestjs/common';
import type { Job } from 'bullmq';
import { DelayedError, UnrecoverableError } from 'bullmq';
import { JobRunnerService } from '../outbox/job-runner.service';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import type { QueueName } from './queue-config';
import type { QueueData } from './queue-registry.service';
import { QueueRegistry } from './queue-registry.service';
import { SchedulesService } from './schedules.service';

/** The BullMQ job name of a timed task's tick (a job scheduler), not an outbox row. */
export const SCHEDULE_TICK = 'schedule-tick';

/**
 * Runs what BullMQ delivers (QUEUE_DRIVER=bullmq, in workers). BullMQ only says "look at row
 * N": the row in Postgres is the truth. The adapter claims it atomically with a per-user permit
 * (JobRunnerService.claimById), runs the same handler as the Postgres driver, and maps the
 * outcome back to BullMQ: done, try later (delayed, no retry used), or give up
 * (UnrecoverableError, after onDead ran).
 */
@Injectable()
export class WorkerAdapter implements OnApplicationBootstrap {
  constructor(
    private readonly registry: QueueRegistry,
    private readonly runner: JobRunnerService,
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly schedules: SchedulesService,
  ) {}

  onApplicationBootstrap(): void {
    if (this.registry.driver !== 'bullmq' || !this.runner.enabled) return;
    this.registry.startWorkers((queue) => (job, token) => this.process(queue, job, token));
  }

  async process(queue: QueueName, job: Job<QueueData>, token?: string): Promise<void> {
    if (job.name === SCHEDULE_TICK) {
      await this.schedules.fire(String((job.data as { target?: unknown }).target), job.timestamp);
      return;
    }
    const id = job.data.backgroundJobId;
    const { aiRunningPerUser } = await this.settings.get();
    const claim = await this.runner.claimById(id, aiRunningPerUser);
    // Finished, deleted, or not ours: nothing to do, and BullMQ forgets it.
    if (!claim) return;
    if ('retryAt' in claim) return this.later(job, claim.retryAt, token);
    const outcome = await this.runner.runClaimed(claim.job);
    if (outcome === 'retry') {
      // Queued again with a back-off in Postgres: BullMQ waits the same time.
      const row = await this.prisma.backgroundJob.findUnique({
        where: { id },
        select: { runAt: true },
      });
      return this.later(job, row?.runAt ?? new Date(), token);
    }
    if (outcome === 'dead') throw new UnrecoverableError(`Job ${String(id)} (${queue}) gave up`);
  }

  /** Puts the job back as delayed until `at`. It doesn't count as a retry in BullMQ. */
  private async later(job: Job, at: Date, token?: string): Promise<never> {
    await job.moveToDelayed(at.getTime(), token);
    throw new DelayedError();
  }
}
