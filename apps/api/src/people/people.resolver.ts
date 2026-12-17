import { Args, ID, Int, Mutation, Query, Resolver } from '@nestjs/graphql';
import type { SessionUser } from '../auth/auth.decorators';
import { CurrentUser } from '../auth/auth.decorators';
import { ContactInsightService } from './contact-insight.service';
import { ContactsService } from './contacts.service';
import { LinkedInSearchService } from './linkedin-search.service';
import { SetContactRoleInput } from './outreach/outreach.model';
import { OutreachService } from './outreach.service';
import { PeopleSearchService } from './people-search.service';
import {
  AddContactInput,
  ContactDetailModel,
  ImprovedDraftModel,
  JobContactModel,
  JobPeopleCountModel,
  JobPeopleModel,
  LinkedInSearchModel,
  LinkedInSearchUsageModel,
  OutreachDraftInput,
  OutreachDraftModel,
  PeopleSummaryModel,
  SetContactStateInput,
} from './people.model';
import { PeopleService } from './people.service';

/** Longest email address (RFC 5321). A longer text is cut, never parsed. */
const MAX_EMAIL = 254;

@Resolver()
export class PeopleResolver {
  constructor(
    private readonly people: PeopleService,
    private readonly search: PeopleSearchService,
    private readonly contacts: ContactsService,
    private readonly outreach: OutreachService,
    private readonly insight: ContactInsightService,
    private readonly linkedIn: LinkedInSearchService,
  ) {}

  @Query(() => OutreachDraftModel, {
    description: 'A message draft to a person, from your profile and Story Bank only. Never sent.',
  })
  outreachDraft(
    @CurrentUser() user: SessionUser,
    @Args('input') input: OutreachDraftInput,
  ): Promise<OutreachDraftModel> {
    return this.outreach.draft(user.id, input);
  }

  @Mutation(() => ImprovedDraftModel, {
    description: 'Improves the draft with your own AI key; unknown claims are dropped',
  })
  improveOutreachDraft(
    @CurrentUser() user: SessionUser,
    @Args('input') input: OutreachDraftInput,
  ): Promise<ImprovedDraftModel> {
    return this.outreach.improve(user.id, input);
  }

  @Mutation(() => Date, {
    nullable: true,
    description: '"I sent it" (sent: false undoes it); returns the date. Nothing is sent.',
  })
  markOutreachSent(
    @CurrentUser() user: SessionUser,
    @Args('input') input: OutreachDraftInput,
    @Args('sent') sent: boolean,
  ): Promise<Date | null> {
    return this.outreach.markSent(user.id, input, sent);
  }

  @Query(() => [JobPeopleCountModel], {
    description: 'People per job for the gold count on My Jobs; empty when People is off',
  })
  jobPeopleCounts(@CurrentUser() user: SessionUser): Promise<JobPeopleCountModel[]> {
    return this.contacts.countsPerJob(user.id);
  }

  @Query(() => PeopleSummaryModel, {
    description: 'Settings › Account summary of your people; works even when People is off',
  })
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

  @Mutation(() => Int, {
    description: 'Takes one email off your "do not contact" list; returns how many entries went',
  })
  unblockEmail(
    @CurrentUser() user: SessionUser,
    @Args('email', { type: () => String }) email: string,
  ): Promise<number> {
    return this.contacts.unblockEmail(user.id, email.slice(0, MAX_EMAIL));
  }

  @Mutation(() => Int, { description: 'Empties your "do not contact" list; returns how many' })
  clearBlockedContacts(@CurrentUser() user: SessionUser): Promise<number> {
    return this.contacts.clearBlocked(user.id);
  }

  @Mutation(() => Int, {
    description: 'Keep separate: this person is not the same as the others with that name',
  })
  keepContactsSeparate(
    @CurrentUser() user: SessionUser,
    @Args('contactId', { type: () => Int }) contactId: number,
  ): Promise<number> {
    return this.contacts.keepSeparate(user.id, contactId);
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

  @Query(() => Boolean, {
    description: 'True when Outreach (saved messages and follow-ups) is on for you; admins first',
  })
  outreachEnabled(@CurrentUser() user: SessionUser): Promise<boolean> {
    return this.people.outreachEnabledFor(user.id);
  }

  @Query(() => ContactDetailModel, {
    description: 'One of your contacts across all your jobs: shared proof, relevance per job',
  })
  contactDetail(
    @CurrentUser() user: SessionUser,
    @Args('contactId', { type: () => Int }) contactId: number,
  ): Promise<ContactDetailModel> {
    return this.insight.detail(user.id, contactId);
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
    description:
      'Find with Hunter: asks Hunter.io now (your own key, 1 of your daily Hunter searches); Hunter\'s line in "Where we looked" shows the result',
  })
  findPeopleWithHunter(
    @CurrentUser() user: SessionUser,
    @Args('jobId', { type: () => ID }) jobId: string,
  ): Promise<JobPeopleModel> {
    return this.search.findWithHunter(user.id, jobId);
  }

  @Query(() => LinkedInSearchUsageModel, {
    description: 'Hunter searches left today, and the daily limit',
  })
  hunterSearchUsage(@CurrentUser() user: SessionUser): Promise<LinkedInSearchUsageModel> {
    return this.search.hunterLeft(user.id);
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

  @Mutation(() => JobPeopleModel, {
    description: 'The website found for you is wrong: forget it and do not look for one again',
  })
  rejectFoundWebsite(
    @CurrentUser() user: SessionUser,
    @Args('jobId', { type: () => ID }) jobId: string,
  ): Promise<JobPeopleModel> {
    return this.search.rejectFoundWebsite(user.id, jobId);
  }

  @Mutation(() => Boolean, { description: 'Keep, Not relevant, or New for a person on a job' })
  setContactState(
    @CurrentUser() user: SessionUser,
    @Args('input') input: SetContactStateInput,
  ): Promise<boolean> {
    return this.search.setState(user.id, input);
  }

  @Mutation(() => JobContactModel, {
    description: "Your correction of a person's role for this job only; null resets it",
  })
  setContactRole(
    @CurrentUser() user: SessionUser,
    @Args('input') input: SetContactRoleInput,
  ): Promise<JobContactModel> {
    return this.search.setRole(user.id, input);
  }

  @Mutation(() => JobContactModel, { description: 'Adds a person you found, with the link' })
  addContact(
    @CurrentUser() user: SessionUser,
    @Args('input') input: AddContactInput,
  ): Promise<JobContactModel> {
    return this.search.add(user.id, input);
  }

  @Mutation(() => LinkedInSearchModel, {
    description:
      'Find automatically: asks Brave (your own key, 1 search) for LinkedIn profiles at this company. Nothing is saved; add a person with addContact',
  })
  findPeopleOnLinkedIn(
    @CurrentUser() user: SessionUser,
    @Args('jobId', { type: () => ID }) jobId: string,
  ): Promise<LinkedInSearchModel> {
    return this.linkedIn.find(user.id, jobId);
  }

  @Query(() => LinkedInSearchUsageModel, {
    description: 'Automatic LinkedIn searches left today, and the daily limit',
  })
  linkedInSearchUsage(@CurrentUser() user: SessionUser): Promise<LinkedInSearchUsageModel> {
    return this.linkedIn.left(user.id);
  }
}
