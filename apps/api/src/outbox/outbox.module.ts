import { Module } from '@nestjs/common';
import { JobRunnerService } from './job-runner.service';
import { OutboxService } from './outbox.service';

/**
 * Durable background jobs in PostgreSQL. Depends on the database only, so any feature module can
 * import it to save jobs and register the handlers it owns, without import cycles.
 */
@Module({
  providers: [OutboxService, JobRunnerService],
  exports: [OutboxService, JobRunnerService],
})
export class OutboxModule {}
