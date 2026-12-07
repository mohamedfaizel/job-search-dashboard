import type { OnModuleDestroy } from '@nestjs/common';
import { Injectable, Logger } from '@nestjs/common';
import type { Job, Processor } from 'bullmq';
import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { redisUrl } from '../common/limits/redis-config';
import { errorText } from '../outbox/backoff';
import type { QueueName } from './queue-config';
import { BULL_PREFIX, bullJobId, QUEUES, queueDriver } from './queue-config';

const HOUR_S = 60 * 60;
/** Finished jobs leave Redis after a day, failed ones after a week. History stays in Postgres. */
const KEEP = { removeOnComplete: { age: 24 * HOUR_S }, removeOnFail: { age: 7 * 24 * HOUR_S } };

/** What Redis holds for a job: the outbox row id, never the payload or a user id. */
export interface QueueData {
  backgroundJobId: number;
}

/** The outbox row fields the relay needs to publish it. */
export interface PublishRow {
  id: number;
  kind: string;
  runAt: Date;
  priority: number;
}

/**
 * Our thin wrapper around plain BullMQ (free, no Pro features): the five queues, their
 * workers, one Redis connection, and a clean shutdown. Only used with QUEUE_DRIVER=bullmq.
 */
@Injectable()
export class QueueRegistry implements OnModuleDestroy {
  private readonly log = new Logger('Queues');
  readonly driver = queueDriver();
  private redis: Redis | null = null;
  private readonly queues = new Map<QueueName, Queue>();
  private readonly workers: Worker[] = [];

  /** BullMQ needs maxRetriesPerRequest null: its commands wait for Redis instead of failing. */
  private connection(): Redis {
    this.redis ??= new Redis(redisUrl(), { maxRetriesPerRequest: null });
    return this.redis;
  }

  queue(name: QueueName): Queue {
    let queue = this.queues.get(name);
    if (!queue) {
      queue = new Queue(name, { connection: this.connection(), prefix: BULL_PREFIX });
      queue.on('error', (error: Error) => {
        this.log.warn(`Queue ${name}: ${error.message}`);
      });
      this.queues.set(name, queue);
    }
    return queue;
  }

  /**
   * Adds an outbox row to its queue with job id bj-<row id>. A row that is already waiting,
   * delayed or running there is left alone (a second add would do nothing anyway). One that
   * already finished there (a retry after a crash, or a rebuild) is removed and added again.
   */
  async publish(name: QueueName, row: PublishRow, now = Date.now()): Promise<void> {
    const queue = this.queue(name);
    const jobId = bullJobId(row.id);
    const existing = await queue.getJob(jobId);
    if (existing) {
      const state = await existing.getState();
      if (state !== 'completed' && state !== 'failed') return;
      await existing.remove();
    }
    const data: QueueData = { backgroundJobId: row.id };
    await queue.add(row.kind, data, {
      jobId,
      delay: Math.max(0, row.runAt.getTime() - now),
      priority: row.priority,
      ...KEEP,
    });
  }

  /**
   * Starts one worker per queue in this process (RUN_MODE worker or all). Never waits for
   * Redis: when it is down the workers connect once it is back, and jobs wait in Postgres.
   */
  startWorkers(processor: (queue: QueueName) => Processor<QueueData>): void {
    for (const name of Object.keys(QUEUES) as QueueName[]) {
      const settings: { concurrency: number; global?: number } = QUEUES[name];
      // Whole cluster: one Resume-Matcher run at a time (free BullMQ global concurrency).
      if (settings.global) {
        this.queue(name)
          .setGlobalConcurrency(settings.global)
          .catch((error: unknown) => {
            this.log.warn(`Queue ${name}: could not set its limit: ${errorText(error)}`);
          });
      }
      const worker = new Worker<QueueData>(name, processor(name), {
        connection: this.connection(),
        prefix: BULL_PREFIX,
        concurrency: settings.concurrency,
        // The Postgres lease decides who may run a job; BullMQ's stalled check only redelivers.
        maxStalledCount: 1_000,
      });
      worker.on('error', (error: Error) => {
        this.log.warn(`Worker ${name}: ${errorText(error)}`);
      });
      worker.on('failed', (job: Job | undefined, error: Error) => {
        if (job) this.log.warn(`BullMQ job ${String(job.id)} (${name}) failed: ${error.message}`);
      });
      this.workers.push(worker);
    }
  }

  /** For tests: this process's workers stop taking jobs (running ones finish), or start again. */
  async pause(): Promise<void> {
    await Promise.all(this.workers.map((worker) => worker.pause()));
  }

  resume(): void {
    for (const worker of this.workers) void worker.resume();
  }

  /**
   * Safe stop: workers take no new jobs and wait for running ones, then Redis closes. With
   * Redis down nothing can be handed back to it, so they stop at once: the Postgres lease
   * brings any running job back.
   */
  async onModuleDestroy(): Promise<void> {
    if (this.redis?.status === 'ready') {
      await Promise.allSettled(this.workers.map((worker) => worker.close()));
      await Promise.allSettled([...this.queues.values()].map((queue) => queue.close()));
    } else {
      for (const worker of this.workers) void worker.close(true).catch(() => undefined);
    }
    this.redis?.disconnect();
  }
}
