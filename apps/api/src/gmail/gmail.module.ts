import { Module } from '@nestjs/common';
import { CalendarModule } from '../calendar/calendar.module';
import { JobsModule } from '../jobs/jobs.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { PeopleModule } from '../people/people.module';
import { GmailController } from './gmail.controller';
import { GmailResolver } from './gmail.resolver';
import { GmailService } from './gmail.service';
import { GoogleClientModule } from './google-client.module';
import { GoogleConnectService } from './google-connect.service';

/** Connect Gmail accounts (read-only) and turn employer replies into tracker suggestions. */
@Module({
  imports: [JobsModule, CalendarModule, GoogleClientModule, NotificationsModule, PeopleModule],
  controllers: [GmailController],
  providers: [GmailService, GmailResolver, GoogleConnectService],
})
export class GmailModule {}
