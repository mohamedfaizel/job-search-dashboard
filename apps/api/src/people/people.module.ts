import { Module } from '@nestjs/common';
import { ApiKeysModule } from '../api-keys/api-keys.module';
import { OutboxModule } from '../outbox/outbox.module';
import { CompanySiteService } from './company-site.service';
import { ContactStore } from './contact-store.service';
import { ContactsService } from './contacts.service';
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
  imports: [OutboxModule, ApiKeysModule],
  providers: [
    PeopleService,
    PeopleResolver,
    ContactStore,
    PeopleSearchService,
    CompanySiteService,
    SiteReader,
    ContactsService,
    OutreachService,
    UsageService,
    SiteCache,
  ],
  exports: [PeopleService],
})
export class PeopleModule {}
