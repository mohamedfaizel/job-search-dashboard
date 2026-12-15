import { Global, Module } from '@nestjs/common';
import { DiscoveryModule } from '@nestjs/core';
import { OutboxModule } from '../outbox/outbox.module';
import { HeartbeatService } from './heartbeat.service';
import { QueueRegistry } from './queue-registry.service';
import { QueueRecovery } from './recovery.service';
import { OutboxRelay } from './relay.service';
import { SchedulesService } from './schedules.service';
import { WorkerAdapter } from './worker-adapter.service';

/**
 * Redis + BullMQ delivery for the outbox (ADR-002): workers relay saved jobs to BullMQ, run them
 * through the adapter, and run the @Cron timed tasks as BullMQ job schedulers.
 */
@Global()
@Module({
  imports: [DiscoveryModule, OutboxModule],
  providers: [
    QueueRegistry,
    OutboxRelay,
    WorkerAdapter,
    SchedulesService,
    HeartbeatService,
    QueueRecovery,
  ],
  exports: [QueueRegistry, SchedulesService, OutboxRelay, QueueRecovery],
})
export class QueueModule {}
