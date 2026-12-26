import { join } from 'node:path';
import type { ApolloDriverConfig } from '@nestjs/apollo';
import { ApolloDriver } from '@nestjs/apollo';
import type { DynamicModule } from '@nestjs/common';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { GraphQLModule } from '@nestjs/graphql';
import { AccountModule } from './account/account.module';
import { AdminModule } from './admin/admin.module';
import { AlertJobsModule } from './alert-jobs/alert-jobs.module';
import { ApiKeysModule } from './api-keys/api-keys.module';
import { AuthModule } from './auth/auth.module';
import { BriefingModule } from './briefing/briefing.module';
import { CalendarModule } from './calendar/calendar.module';
import { formatApiError } from './common/api-error';
import { LimitsModule } from './common/limits/limits.module';
import { queryLimits } from './common/query-limits';
import { FollowUpDraftsModule } from './follow-up-drafts/follow-up-drafts.module';
import { GmailModule } from './gmail/gmail.module';
import { HealthModule } from './health/health.module';
import { InsightsModule } from './insights/insights.module';
import { JobPageModule } from './job-page/job-page.module';
import { JobsModule } from './jobs/jobs.module';
import { KeyPoolModule } from './key-pool/key-pool.module';
import { LivenessModule } from './liveness/liveness.module';
import { MessageTemplatesModule } from './message-templates/message-templates.module';
import { MessagesModule } from './messages/messages.module';
import { NightlyKitsModule } from './nightly-kits/nightly-kits.module';
import { NoReplyModule } from './no-reply/no-reply.module';
import { NotificationsModule } from './notifications/notifications.module';
import { OfferNotesModule } from './offer-notes/offer-notes.module';
import { OutboxModule } from './outbox/outbox.module';
import { PeopleModule } from './people/people.module';
import { PrismaModule } from './prisma/prisma.module';
import { ProfileModule } from './profile/profile.module';
import { checkQueueDriver } from './queue/queue-config';
import { QueueModule } from './queue/queue.module';
import { ResumeBuilderModule } from './resume-builder/resume-builder.module';
import { ResumeMatcherModule } from './resume-matcher/resume-matcher.module';
import { RewriteModule } from './rewrite/rewrite.module';
import { SalaryModule } from './salary/salary.module';
import { SavedAnswersModule } from './saved-answers/saved-answers.module';
import { SavedSearchesModule } from './saved-searches/saved-searches.module';
import { SearchTipsModule } from './search-tips/search-tips.module';
import { SettingsModule } from './settings/settings.module';
import { StoriesModule } from './stories/stories.module';
import { SyncModule } from './sync/sync.module';
import { TranslateModule } from './translate/translate.module';
import { VideoGuidesModule } from './video-guides/video-guides.module';

@Module({
  imports: [
    // Reads the repo-root .env so every app shares one config file.
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['../../.env', '.env'] }),
    GraphQLModule.forRoot<ApolloDriverConfig>({
      driver: ApolloDriver,
      // Code-first: the schema is generated from the TypeScript classes. In tests it stays in
      // memory; otherwise it is written to schema.gql so you can read the whole API in one file.
      autoSchemaFile: process.env['NODE_ENV'] === 'test' ? true : join(process.cwd(), 'schema.gql'),
      sortSchema: true,
      // Resolvers get the request (to read the session cookie) and response (to set it).
      context: ({ req, res }: { req: unknown; res: unknown }) => ({ req, res }),
      // Puts an error's code and values (see common/api-error.ts) where the web app reads them,
      // and leaves out internals.
      formatError: formatApiError,
      // One request can't ask the same thing hundreds of times or nest without end.
      validationRules: queryLimits(),
    }),
    PrismaModule,
    // Login, sign-up and page-reading limits in Redis, shared by every API copy.
    LimitsModule,
    // Durable background jobs (BackgroundJob table), run by JobRunnerService.
    OutboxModule,
    // BullMQ on Redis: the relay, BullMQ workers and job schedulers.
    QueueModule,
    SettingsModule,
    ApiKeysModule,
    AuthModule,
    HealthModule,
    JobsModule,
    SyncModule,
    SavedSearchesModule,
    BriefingModule,
    NightlyKitsModule,
    RewriteModule,
    ProfileModule,
    ResumeMatcherModule,
    ResumeBuilderModule,
    InsightsModule,
    LivenessModule,
    NotificationsModule,
    SavedAnswersModule,
    StoriesModule,
    MessageTemplatesModule,
    PeopleModule,
    AccountModule,
    AdminModule,
    KeyPoolModule,
    SalaryModule,
    GmailModule,
    AlertJobsModule,
    JobPageModule,
    CalendarModule,
    MessagesModule,
    NoReplyModule,
    FollowUpDraftsModule,
    SearchTipsModule,
    OfferNotesModule,
    TranslateModule,
    VideoGuidesModule,
  ],
})
export class AppModule {
  /**
   * The app module, after a check that .env doesn't ask for the retired Postgres queue. Timed
   * tasks run as BullMQ job schedulers in workers (queue/schedules.service.ts), so the
   * @nestjs/schedule timers (ScheduleModule) are never started. RUN_MODE decides which process
   * runs background work (JobRunnerService, run-mode.ts).
   */
  static boot(): DynamicModule {
    checkQueueDriver();
    return { module: AppModule };
  }
}
