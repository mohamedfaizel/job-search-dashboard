import { Module } from '@nestjs/common';
import { ApiKeysModule } from '../api-keys/api-keys.module';
import { InsightsModule } from '../insights/insights.module';
import { LivenessModule } from '../liveness/liveness.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { OutboxModule } from '../outbox/outbox.module';
import { RewriteModule } from '../rewrite/rewrite.module';
import { CoverLetterService } from './cover-letter.service';
import { NightlyKitsResolver } from './nightly-kits.resolver';
import { NightlyKitsService } from './nightly-kits.service';

/** Apply kits: the kits of the jobs Autopilot queued, written with the user's own AI key. */
@Module({
  imports: [
    ApiKeysModule,
    InsightsModule,
    LivenessModule,
    NotificationsModule,
    OutboxModule,
    RewriteModule,
  ],
  providers: [NightlyKitsService, CoverLetterService, NightlyKitsResolver],
  exports: [NightlyKitsService],
})
export class NightlyKitsModule {}
