import { Module } from '@nestjs/common';
import { InsightsModule } from '../insights/insights.module';
import { JobRemovalResolver } from './job-removal.resolver';
import { JobRemovalService } from './job-removal.service';
import { JobsResolver } from './jobs.resolver';
import { JobsService } from './jobs.service';
import { TableSettingsResolver } from './table-settings.resolver';

@Module({
  imports: [InsightsModule],
  providers: [
    JobsService,
    JobsResolver,
    TableSettingsResolver,
    JobRemovalService,
    JobRemovalResolver,
  ],
  exports: [JobsService, JobRemovalService],
})
export class JobsModule {}
