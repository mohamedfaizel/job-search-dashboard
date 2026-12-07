import { Global, Module } from '@nestjs/common';
import { DiscoveryModule } from '@nestjs/core';
import { OutboxModule } from '../outbox/outbox.module';
import { QueueRegistry } from './queue-registry.service';
import { OutboxRelay } from './relay.service';
import { SchedulesService } from './schedules.service';
import { WorkerAdapter } from './worker-adapter.service';

/**
 * Redis + BullMQ delivery for the outbox (design v4, PR 3). Off unless QUEUE_DRIVER=bullmq:
 * then workers relay saved jobs to BullMQ, run them through the adapter, and replace the @Cron
 * timers with BullMQ job schedulers.
 */
@Global()
@Module({
  imports: [DiscoveryModule, OutboxModule],
  providers: [QueueRegistry, OutboxRelay, WorkerAdapter, SchedulesService],
  exports: [QueueRegistry, SchedulesService, OutboxRelay],
})
export class QueueModule {}
