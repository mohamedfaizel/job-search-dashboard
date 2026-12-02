import { Args, ID, Int, Mutation, Query, Resolver } from '@nestjs/graphql';
import type { SessionUser } from '../auth/auth.decorators';
import { CurrentUser } from '../auth/auth.decorators';
import { ContactsService } from './contacts.service';
import { PeopleSearchService } from './people-search.service';
import {
  AddContactInput,
  JobContactModel,
  JobPeopleCountModel,
  JobPeopleModel,
  PeopleSummaryModel,
  SetContactStateInput,
} from './people.model';
import { PeopleService } from './people.service';

@Resolver()
export class PeopleResolver {
  constructor(
    private readonly people: PeopleService,
    private readonly search: PeopleSearchService,
    private readonly contacts: ContactsService,
  ) {}

  @Query(() => [JobPeopleCountModel], {
    description: 'People per job for the gold count on My Jobs; empty when People is off',
  })
  jobPeopleCounts(@CurrentUser() user: SessionUser): Promise<JobPeopleCountModel[]> {
    return this.contacts.countsPerJob(user.id);
  }

  @Query(() => PeopleSummaryModel, { description: 'Settings › Account summary of your people' })
  peopleSummary(@CurrentUser() user: SessionUser): Promise<PeopleSummaryModel> {
    return this.contacts.summary(user.id);
  }

  @Mutation(() => Boolean, { description: 'Deletes one person and all their proof' })
  deleteContact(
    @CurrentUser() user: SessionUser,
    @Args('contactId', { type: () => Int }) contactId: number,
  ): Promise<boolean> {
    return this.contacts.delete(user.id, contactId);
  }

  @Mutation(() => Boolean, {
    description: 'Do not contact: deletes the person and keeps a hash so they never come back',
  })
  blockContact(
    @CurrentUser() user: SessionUser,
    @Args('contactId', { type: () => Int }) contactId: number,
  ): Promise<boolean> {
    return this.contacts.block(user.id, contactId);
  }

  @Mutation(() => Int, { description: 'Deletes all your people and searches; returns how many' })
  deleteAllContacts(@CurrentUser() user: SessionUser): Promise<number> {
    return this.contacts.deleteAll(user.id);
  }

  @Mutation(() => Boolean, {
    description: 'You say two people are one: merges mergeId into keepId',
  })
  mergeContacts(
    @CurrentUser() user: SessionUser,
    @Args('keepId', { type: () => Int }) keepId: number,
    @Args('mergeId', { type: () => Int }) mergeId: number,
  ): Promise<boolean> {
    return this.contacts.merge(user.id, keepId, mergeId);
  }

  @Query(() => Boolean, {
    description: 'True when People Intelligence is on for you (admins first, then everyone)',
  })
  peopleEnabled(@CurrentUser() user: SessionUser): Promise<boolean> {
    return this.people.enabledFor(user.id);
  }

  @Query(() => JobPeopleModel, { description: 'The People tab of one of your jobs' })
  jobPeople(
    @CurrentUser() user: SessionUser,
    @Args('jobId', { type: () => ID }) jobId: string,
  ): Promise<JobPeopleModel> {
    return this.search.forJob(user.id, jobId);
  }

  @Mutation(() => JobPeopleModel, {
    description: 'Looks for the people behind this job in the background; poll jobPeople',
  })
  findPeople(
    @CurrentUser() user: SessionUser,
    @Args('jobId', { type: () => ID }) jobId: string,
  ): Promise<JobPeopleModel> {
    return this.search.find(user.id, jobId);
  }

  @Mutation(() => JobPeopleModel, {
    description: "Saves the company's website for you only (empty removes it); never shared",
  })
  setCompanyWebsite(
    @CurrentUser() user: SessionUser,
    @Args('jobId', { type: () => ID }) jobId: string,
    @Args('website') website: string,
  ): Promise<JobPeopleModel> {
    return this.search.setWebsite(user.id, jobId, website);
  }

  @Mutation(() => Boolean, { description: 'Keep, Not relevant, or New for a person on a job' })
  setContactState(
    @CurrentUser() user: SessionUser,
    @Args('input') input: SetContactStateInput,
  ): Promise<boolean> {
    return this.search.setState(user.id, input);
  }

  @Mutation(() => JobContactModel, { description: 'Adds a person you found, with the link' })
  addContact(
    @CurrentUser() user: SessionUser,
    @Args('input') input: AddContactInput,
  ): Promise<JobContactModel> {
    return this.search.add(user.id, input);
  }
}
