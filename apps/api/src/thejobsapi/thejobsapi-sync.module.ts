import { Module } from '@nestjs/common';
import { ApiKeysModule } from '../api-keys/api-keys.module';
import { JobsModule } from '../jobs/jobs.module';
import { TheJobsApiSyncService } from './thejobsapi-sync.service';
import { TheJobsApiModule } from './thejobsapi.module';

/** The Jobs API imports, with the user's own key. */
@Module({
  imports: [TheJobsApiModule, ApiKeysModule, JobsModule],
  providers: [TheJobsApiSyncService],
  exports: [TheJobsApiSyncService],
})
export class TheJobsApiSyncModule {}
