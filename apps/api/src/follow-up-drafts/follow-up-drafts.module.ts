import { Module } from '@nestjs/common';
import { ApiKeysModule } from '../api-keys/api-keys.module';
import { GoogleClientModule } from '../gmail/google-client.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { FollowUpDraftsService } from './follow-up-drafts.service';

/** Follow-up emails written into your Gmail Drafts (never sent by the app). */
@Module({
  imports: [ApiKeysModule, GoogleClientModule, NotificationsModule],
  providers: [FollowUpDraftsService],
})
export class FollowUpDraftsModule {}
