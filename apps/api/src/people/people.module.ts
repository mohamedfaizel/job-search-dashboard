import { Module } from '@nestjs/common';
import { OutboxModule } from '../outbox/outbox.module';
import { ContactStore } from './contact-store.service';
import { PeopleSearchService } from './people-search.service';
import { PeopleResolver } from './people.resolver';
import { PeopleService } from './people.service';

/**
 * People Intelligence: finding the hiring manager or recruiter for a job (see the
 * people-discovery skill). Rollout flag, retention clean-up, and finding people in the job ad.
 */
@Module({
  imports: [OutboxModule],
  providers: [PeopleService, PeopleResolver, ContactStore, PeopleSearchService],
  exports: [PeopleService],
})
export class PeopleModule {}
