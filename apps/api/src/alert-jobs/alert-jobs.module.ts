import { Module } from '@nestjs/common';
import { AdzunaModule } from '../adzuna/adzuna.module';
import { ApiKeysModule } from '../api-keys/api-keys.module';
import { ArbeitnowModule } from '../arbeitnow/arbeitnow.module';
import { ArbeitsagenturModule } from '../arbeitsagentur/arbeitsagentur.module';
import { CompanyBoardsModule } from '../company-boards/company-boards.module';
import { GoogleClientModule } from '../gmail/google-client.module';
import { InsightsModule } from '../insights/insights.module';
import { JobPageModule } from '../job-page/job-page.module';
import { JobsModule } from '../jobs/jobs.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { AlertChromeService } from './alert-chrome.service';
import { AlertCompleteService } from './alert-complete.service';
import { AlertJobsResolver } from './alert-jobs.resolver';
import { AlertJobsService } from './alert-jobs.service';
import { AlertSetupService } from './alert-setup.service';
import { AlertSummaryService } from './alert-summary.service';
import { PageCaptureService } from './page-capture.service';

/**
 * Jobs from job alert emails in your connected Gmail, completed from free sources, with set-up
 * buttons per saved search, company watch suggestions and an 8:00 summary.
 */
@Module({
  imports: [
    JobsModule,
    GoogleClientModule,
    NotificationsModule,
    CompanyBoardsModule,
    ArbeitsagenturModule,
    ArbeitnowModule,
    AdzunaModule,
    ApiKeysModule,
    InsightsModule,
    JobPageModule,
  ],
  providers: [
    AlertJobsService,
    AlertCompleteService,
    AlertChromeService,
    AlertSetupService,
    AlertSummaryService,
    AlertJobsResolver,
    PageCaptureService,
  ],
})
export class AlertJobsModule {}
