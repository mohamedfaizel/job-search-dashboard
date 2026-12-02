import { Module } from '@nestjs/common';
import { PeopleResolver } from './people.resolver';
import { PeopleService } from './people.service';

/**
 * People Intelligence: finding the hiring manager or recruiter for a job (see the
 * people-discovery skill). This first step holds the rollout flag and the retention clean-up.
 */
@Module({
  providers: [PeopleService, PeopleResolver],
  exports: [PeopleService],
})
export class PeopleModule {}
