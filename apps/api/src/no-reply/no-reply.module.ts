import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { NoReplyResolver } from './no-reply.resolver';
import { NoReplyService } from './no-reply.service';

/** Applied jobs with no news for 30 days move to No reply by themselves (Undo in the bell). */
@Module({
  imports: [NotificationsModule],
  providers: [NoReplyService, NoReplyResolver],
})
export class NoReplyModule {}
