import { Module } from '@nestjs/common';
import { ApiKeysModule } from '../api-keys/api-keys.module';
import { GoogleClientModule } from '../gmail/google-client.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { OutboxModule } from '../outbox/outbox.module';
import { BlockKeys } from './block-keys.service';
import { CompanySiteService } from './company-site.service';
import { ContactInsightService } from './contact-insight.service';
import { ContactStore } from './contact-store.service';
import { ContactsService } from './contacts.service';
import { FixtureSiteReader, testSitesDir } from './fixture-site-reader';
import { HunterPeople } from './hunter-people.service';
import { LinkedInSearchService } from './linkedin-search.service';
import { FollowUpService } from './outreach/follow-up.service';
import { GmailSendService } from './outreach/gmail-send.service';
import { OutreachThreadService } from './outreach/outreach-thread.service';
import { OutreachResolver } from './outreach/outreach.resolver';
import { OutreachService } from './outreach.service';
import { PeopleSearchService } from './people-search.service';
import { PeopleResolver } from './people.resolver';
import { PeopleService } from './people.service';
import { SiteCache } from './site-cache.service';
import { SiteReader } from './site-reader.service';
import { UsageService } from './usage.service';

/**
 * People Intelligence: finding the hiring manager or recruiter for a job (see the
 * people-discovery skill). Rollout flag, retention clean-up, and finding people in the job ad and on company pages.
 */
@Module({
  imports: [OutboxModule, ApiKeysModule, NotificationsModule, GoogleClientModule],
  providers: [
    PeopleService,
    PeopleResolver,
    ContactStore,
    PeopleSearchService,
    CompanySiteService,
    HunterPeople,
    LinkedInSearchService,
    {
      // The browser tests read fake company sites from files; everyone else reads the web.
      provide: SiteReader,
      useFactory: () => {
        const dir = testSitesDir();
        return dir ? new FixtureSiteReader(dir) : new SiteReader();
      },
    },
    ContactsService,
    ContactInsightService,
    OutreachService,
    OutreachThreadService,
    FollowUpService,
    GmailSendService,
    OutreachResolver,
    UsageService,
    SiteCache,
    BlockKeys,
  ],
  exports: [PeopleService],
})
export class PeopleModule {}
