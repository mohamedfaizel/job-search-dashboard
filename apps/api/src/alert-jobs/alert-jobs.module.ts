import { Module } from '@nestjs/common';
import { AdzunaModule } from '../adzuna/adzuna.module';
import { ApiKeysModule } from '../api-keys/api-keys.module';
import { ArbeitnowModule } from '../arbeitnow/arbeitnow.module';
import { ArbeitsagenturModule } from '../arbeitsagentur/arbeitsagentur.module';
import { CompanyBoardsModule } from '../company-boards/company-boards.module';
import { GoogleClientModule } from '../gmail/google-client.module';
import { JobsModule } from '../jobs/jobs.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { AlertChromeService } from './alert-chrome.service';
import { AlertCompleteService } from './alert-complete.service';
import { AlertJobsResolver } from './alert-jobs.resolver';
import { AlertJobsService } from './alert-jobs.service';

/** Jobs from job alert emails in your connected Gmail, completed from free sources. */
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
  ],
  providers: [AlertJobsService, AlertCompleteService, AlertChromeService, AlertJobsResolver],
})
export class AlertJobsModule {}
