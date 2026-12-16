import { Module } from '@nestjs/common';
import { InsightsModule } from '../insights/insights.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { OutboxModule } from '../outbox/outbox.module';
import { ExportResolver } from './export/export.resolver';
import { ExportService } from './export/export.service';
import { JobCleanupService } from './job-cleanup.service';
import { JobRemovalResolver } from './job-removal.resolver';
import { JobRemovalService } from './job-removal.service';
import { JobsResolver } from './jobs.resolver';
import { JobsService } from './jobs.service';
import { TableSettingsResolver } from './table-settings.resolver';

@Module({
  imports: [InsightsModule, NotificationsModule, OutboxModule],
  providers: [
    JobsService,
    JobsResolver,
    TableSettingsResolver,
    JobRemovalService,
    JobRemovalResolver,
    JobCleanupService,
    ExportService,
    ExportResolver,
  ],
  exports: [JobsService, JobRemovalService],
})
export class JobsModule {}
