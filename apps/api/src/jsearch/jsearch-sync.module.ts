import { Module } from '@nestjs/common';
import { ApiKeysModule } from '../api-keys/api-keys.module';
import { JobsModule } from '../jobs/jobs.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { JSearchSyncService } from './jsearch-sync.service';
import { JSearchModule } from './jsearch.module';

/** JSearch imports: one page per run, with the user's own key and monthly limit. */
@Module({
  imports: [JSearchModule, ApiKeysModule, JobsModule, NotificationsModule],
  providers: [JSearchSyncService],
  exports: [JSearchSyncService],
})
export class JSearchSyncModule {}
