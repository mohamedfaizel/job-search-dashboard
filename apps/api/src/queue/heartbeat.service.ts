import type { OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { Injectable } from '@nestjs/common';
import { LimitsRedis } from '../common/limits/limits-redis';
import { JobRunnerService } from '../outbox/job-runner.service';

/** How often a worker says it is alive. Admin shows red after 60 s without one. */
export const BEAT_EVERY_MS = 15_000;

/**
 * Every process that runs background jobs (RUN_MODE worker or all, either driver) writes a
 * heartbeat to Redis every 15 seconds, so Admin › Queues can show how many workers are alive.
 */
@Injectable()
export class HeartbeatService implements OnApplicationBootstrap, OnModuleDestroy {
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly redis: LimitsRedis,
    private readonly runner: JobRunnerService,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.runner.enabled) return;
    void this.beat();
    this.timer = setInterval(() => {
      void this.beat();
    }, BEAT_EVERY_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  beat(now = Date.now()): Promise<void> {
    return this.redis.beat(this.runner.workerId, now);
  }
}
