import { Module } from '@nestjs/common';
import { JobsModule } from '../jobs/jobs.module';
import { ArbeitnowSyncService } from './arbeitnow-sync.service';

/** Arbeitnow imports: an open job board API, no key. */
@Module({
  imports: [JobsModule],
  providers: [ArbeitnowSyncService],
  exports: [ArbeitnowSyncService],
})
export class ArbeitnowModule {}
