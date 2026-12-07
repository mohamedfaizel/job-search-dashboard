import { Module } from '@nestjs/common';
import { AccountModule } from '../account/account.module';
import { PdfRendererClient } from '../documents/pdf-renderer.client';
import { GoogleClientModule } from '../gmail/google-client.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { ResumeMatcherModule } from '../resume-matcher/resume-matcher.module';
import { AdminResolver } from './admin.resolver';
import { AdminService } from './admin.service';
import { OverviewService } from './overview.service';
import { QueuesService } from './queues.service';

/** Admin pages: overview and server health, background job queues, and managing accounts. */
@Module({
  // The same Google and Resume-Matcher clients the app uses, so the overview checks those.
  imports: [AccountModule, GoogleClientModule, NotificationsModule, ResumeMatcherModule],
  providers: [AdminService, AdminResolver, OverviewService, QueuesService, PdfRendererClient],
})
export class AdminModule {}
