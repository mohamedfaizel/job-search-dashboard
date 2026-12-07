import { Field, ID, InputType, Int, ObjectType, registerEnumType } from '@nestjs/graphql';
import {
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Length,
  MaxLength,
} from 'class-validator';
import {
  ContactJobState,
  ContactRoleKind,
  ContactSource,
  EmailState,
  PeopleSearchStatus,
} from '../generated/prisma/client';
import { ApplicationStatus } from '../generated/prisma/enums';
// Registers ApplicationStatus with GraphQL (shared with the jobs module).
import '../jobs/models/enums';
import { OutreachThreadSummaryModel, RecentOutreachModel } from './outreach/outreach.model';

registerEnumType(ContactRoleKind, { name: 'ContactRoleKind' });
registerEnumType(ContactJobState, { name: 'ContactJobState' });
registerEnumType(ContactSource, { name: 'ContactSource' });
registerEnumType(EmailState, { name: 'EmailState' });
registerEnumType(PeopleSearchStatus, { name: 'PeopleSearchStatus' });

export enum IndicatorLevel {
  HIGH = 'HIGH',
  MEDIUM = 'MEDIUM',
  LOW = 'LOW',
}
registerEnumType(IndicatorLevel, { name: 'IndicatorLevel' });

export enum FreshnessLevel {
  FRESH = 'FRESH',
  AGING = 'AGING',
  OLD = 'OLD',
}
registerEnumType(FreshnessLevel, { name: 'FreshnessLevel' });

/** The finer role (Phase 2.1), read from the title and the job ad's words. */
export enum RoleDetail {
  HIRING_MANAGER = 'HIRING_MANAGER',
  ENGINEERING_MANAGER = 'ENGINEERING_MANAGER',
  HEAD_OF_ENGINEERING = 'HEAD_OF_ENGINEERING',
  HEAD_OF_TEAM = 'HEAD_OF_TEAM',
  CTO = 'CTO',
  TEAM_LEAD = 'TEAM_LEAD',
  TECH_RECRUITER = 'TECH_RECRUITER',
  TALENT_ACQUISITION = 'TALENT_ACQUISITION',
  RECRUITER = 'RECRUITER',
  HR_GENERAL = 'HR_GENERAL',
  LEGAL_REP = 'LEGAL_REP',
  OTHER = 'OTHER',
}
registerEnumType(RoleDetail, { name: 'RoleDetail' });

export enum TeamMatch {
  SAME = 'SAME',
  RELATED = 'RELATED',
  OTHER = 'OTHER',
  UNKNOWN = 'UNKNOWN',
}
registerEnumType(TeamMatch, {
  name: 'TeamMatch',
  description: "How the person's team fits the job's team; UNKNOWN never counts against them",
});

export enum ContactReasonCode {
  AD_HIRING_MANAGER = 'AD_HIRING_MANAGER',
  AD_CONTACT = 'AD_CONTACT',
  TEAM_LEADER = 'TEAM_LEADER',
  LEADER_RELATED_TEAM = 'LEADER_RELATED_TEAM',
  LEADER_OTHER_TEAM = 'LEADER_OTHER_TEAM',
  SENIOR_TECH = 'SENIOR_TECH',
  TECH_RECRUITER = 'TECH_RECRUITER',
  RECRUITER = 'RECRUITER',
  GENERAL = 'GENERAL',
  OLD_EVIDENCE = 'OLD_EVIDENCE',
  UNCHECKED = 'UNCHECKED',
  YOU_SAID = 'YOU_SAID',
}
registerEnumType(ContactReasonCode, { name: 'ContactReasonCode' });

export enum SameNameWhy {
  SAME_COMPANY = 'SAME_COMPANY',
  SAME_EMAIL_DOMAIN = 'SAME_EMAIL_DOMAIN',
  SAME_TITLE = 'SAME_TITLE',
}
registerEnumType(SameNameWhy, { name: 'SameNameWhy' });

/** Why a person is suggested for a job, or a warning about their proof. Text is made by the apps. */
@ObjectType('ContactReason')
export class ContactReasonModel {
  @Field(() => ContactReasonCode)
  code!: ContactReasonCode;

  @Field(() => Int, { nullable: true, description: 'The proof this reason rests on' })
  evidenceId!: number | null;

  @Field(() => String, {
    nullable: true,
    description: 'Team family for team reasons, e.g. FRONTEND',
  })
  team!: string | null;

  @Field(() => Int, { nullable: true, description: 'Age of the newest proof, for OLD_EVIDENCE' })
  days!: number | null;
}

/** Another of your contacts with the same name, and what they share. Never merged by itself. */
@ObjectType('SameNameContact')
export class SameNameContactModel {
  @Field(() => Int)
  id!: number;

  @Field()
  name!: string;

  @Field(() => String, { nullable: true })
  title!: string | null;

  @Field(() => String, { nullable: true })
  company!: string | null;

  @Field(() => [SameNameWhy])
  why!: SameNameWhy[];
}

/** One proof for a contact: where it was read, the exact words, and when. */
@ObjectType('ContactEvidence')
export class ContactEvidenceModel {
  @Field(() => Int)
  id!: number;

  @Field(() => ContactSource)
  source!: ContactSource;

  @Field()
  url!: string;

  @Field({ description: 'The exact words read from the page' })
  quote!: string;

  @Field({ description: 'False when the words could not be found in the page again' })
  quoteMatched!: boolean;

  @Field()
  byAi!: boolean;

  @Field()
  readAt!: Date;
}

/** What we know about an email address, per source. "MX found" never means "verified". */
@ObjectType('ContactEmailCheck')
export class ContactEmailCheckModel {
  @Field(() => EmailState)
  state!: EmailState;

  @Field()
  url!: string;

  @Field()
  checkedAt!: Date;
}

/** A person for one job, with the three separate indicators. */
@ObjectType('JobContact')
export class JobContactModel {
  @Field(() => Int)
  id!: number;

  @Field()
  name!: string;

  @Field(() => String, { nullable: true })
  title!: string | null;

  @Field(() => String, { nullable: true })
  email!: string | null;

  @Field(() => ContactRoleKind)
  roleKind!: ContactRoleKind;

  @Field(() => ContactRoleKind, {
    nullable: true,
    description: 'Your correction of their role for this job; null = what the proof says',
  })
  roleKindByUser!: ContactRoleKind | null;

  @Field(() => ContactJobState)
  state!: ContactJobState;

  @Field(() => IndicatorLevel, { description: 'How close their role is to this job' })
  roleRelevance!: IndicatorLevel;

  @Field(() => IndicatorLevel, { description: 'How sure we are the person and facts are real' })
  evidenceConfidence!: IndicatorLevel;

  @Field(() => FreshnessLevel, { description: 'Age of the newest proof' })
  freshness!: FreshnessLevel;

  @Field(() => Int)
  freshnessDays!: number;

  @Field(() => [ContactEvidenceModel])
  evidence!: ContactEvidenceModel[];

  @Field(() => [ContactEmailCheckModel])
  emailChecks!: ContactEmailCheckModel[];

  @Field(() => Int, { description: 'Your other jobs this person is linked to' })
  otherJobs!: number;

  @Field(() => Int, { description: 'Your other contacts with the same name (never merged)' })
  possiblySame!: number;

  @Field(() => [Int], { description: 'Their ids, for "Merge" when you know they are one person' })
  sameNameIds!: number[];

  @Field(() => [SameNameContactModel], {
    description: 'Same-name contacts that share a company, email domain or title (never merged)',
  })
  sameNames!: SameNameContactModel[];

  @Field(() => RoleDetail)
  roleDetail!: RoleDetail;

  @Field(() => TeamMatch)
  teamMatch!: TeamMatch;

  @Field(() => [ContactReasonModel], { description: 'Why they are suggested, main reason first' })
  reasons!: ContactReasonModel[];

  @Field({ description: 'Gold "Recommended" mark: at most 2 per job' })
  recommended!: boolean;

  @Field(() => [OutreachThreadSummaryModel], {
    description: 'Your messages to them about this job; empty when Outreach is off',
  })
  threads!: OutreachThreadSummaryModel[];

  @Field(() => RecentOutreachModel, {
    nullable: true,
    description: 'You wrote to them about another job in the last 14 days (a soft warning)',
  })
  wroteRecently!: RecentOutreachModel | null;

  @Field(() => Date, {
    nullable: true,
    description: 'When it will be deleted; null while an application keeps it',
  })
  keptUntil!: Date | null;

  @Field(() => Date, {
    nullable: true,
    description: 'When you ticked "I sent it" for this job; the app never sends anything',
  })
  sentAt!: Date | null;
}

/** One place a search looked: the job ad, the home page, an Impressum, a team or career page. */
@ObjectType('SearchedPage')
export class SearchedPageModel {
  @Field({
    description:
      'JOB_AD, JOB_PAGE, HOME, ROBOTS, WEBSITE, IMPRESSUM, TEAM_PAGE, CAREER_PAGE or HUNTER',
  })
  source!: string;

  @Field()
  url!: string;

  @Field(() => Int)
  found!: number;

  @Field(() => String, {
    nullable: true,
    description:
      'Why it was not read: ROBOTS, UNREACHABLE, NOT_FOUND, NO_WEBSITE; for Hunter KEY_INVALID, NO_CREDITS, NOT_ALLOWED or DAILY_LIMIT',
  })
  skipped?: string | null;
}

@ObjectType('PeopleSearch')
export class PeopleSearchModel {
  @Field(() => [SearchedPageModel])
  pages!: SearchedPageModel[];

  @Field(() => PeopleSearchStatus)
  status!: PeopleSearchStatus;

  @Field(() => String, { nullable: true })
  error!: string | null;

  @Field(() => Date, { nullable: true })
  finishedAt!: Date | null;
}

/** The People tab of one job. */
@ObjectType('JobPeople')
export class JobPeopleModel {
  @Field(() => ID)
  jobId!: string;

  @Field(() => String, {
    nullable: true,
    description: 'The company website the search reads; null when we know none',
  })
  website!: string | null;

  @Field({ description: "The company's name, for the Search LinkedIn and Search Google links" })
  companyName!: string;

  @Field({ description: 'True when the website is the one you typed (saved for you only)' })
  websiteIsYours!: boolean;

  @Field({
    description: 'True when the search found the website by itself and you have not confirmed it',
  })
  websiteFound!: boolean;

  @Field(() => PeopleSearchModel, { nullable: true, description: 'Null until you search' })
  search!: PeopleSearchModel | null;

  @Field(() => [JobContactModel])
  contacts!: JobContactModel[];
}

@InputType()
export class SetContactStateInput {
  @Field(() => Int)
  @IsInt()
  contactId!: number;

  @Field(() => ID)
  @IsString()
  jobId!: string;

  @Field(() => ContactJobState)
  @IsIn(Object.values(ContactJobState))
  state!: ContactJobState;
}

/** A person you found yourself, with the page where you found them. */
@InputType()
export class AddContactInput {
  @Field(() => ID)
  @IsString()
  jobId!: string;

  @Field()
  @IsString()
  @Length(3, 120)
  name!: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  title?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsEmail({}, { message: 'Enter a valid email address' })
  @MaxLength(200)
  email?: string;

  @Field({ description: 'Where you found them' })
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  @MaxLength(2000)
  url!: string;

  @Field({ nullable: true, description: 'What the page says, in your words or copied' })
  @IsOptional()
  @IsString()
  @MaxLength(400)
  note?: string;
}

/** How many people one of your jobs has, for the gold count on My Jobs. */
@ObjectType('JobPeopleCount')
export class JobPeopleCountModel {
  @Field(() => ID)
  jobId!: string;

  @Field(() => Int)
  count!: number;
}

/** Settings › Account: what People Intelligence keeps for you. */
@ObjectType('PeopleSummary')
export class PeopleSummaryModel {
  @Field(() => Int)
  contacts!: number;

  @Field(() => Int)
  jobs!: number;

  @Field(() => Int, { description: 'People on your "do not contact" list (only a hash is kept)' })
  blocked!: number;

  @Field({
    description:
      'True when anything People-related is kept for you (people, searches, websites, blocks)',
  })
  hasData!: boolean;
}

/** Which person, for which job, and the draft's language (empty = the ad's language). */
@InputType()
export class OutreachDraftInput {
  @Field(() => ID)
  @IsString()
  jobId!: string;

  @Field(() => Int)
  @IsInt()
  contactId!: number;

  @Field(() => String, { nullable: true, description: '"en" or "de"; empty = the ad\'s language' })
  @IsOptional()
  @IsIn(['en', 'de'])
  language?: string;
}

/** A message draft. The app never sends it: you copy it or open your own mail app. */
@ObjectType('OutreachDraft')
export class OutreachDraftModel {
  @Field(() => String, { nullable: true, description: 'Their published email, if any' })
  to!: string | null;

  @Field()
  subject!: string;

  @Field()
  body!: string;

  @Field({ description: 'GDPR Art. 14: where their details came from and how to object' })
  sourceLine!: string;

  @Field()
  language!: string;

  @Field(() => [String], { description: 'Your saved facts the draft may use' })
  facts!: string[];

  @Field(() => Date, { nullable: true })
  sentAt!: Date | null;

  @Field({ description: 'True when a message to this address came back' })
  emailBounced!: boolean;

  @Field(() => Int, { description: '"Improve with my AI key" uses left today (UTC day)' })
  aiLeftToday!: number;

  @Field(() => Int, { description: 'The daily limit of "Improve with my AI key"' })
  aiDailyLimit!: number;
}

/** "Improve with my AI key": the AI's draft after the fact check. */
@ObjectType('ImprovedDraft')
export class ImprovedDraftModel {
  @Field()
  subject!: string;

  @Field()
  body!: string;

  @Field()
  sourceLine!: string;

  @Field(() => [String], { description: 'Sentences dropped because their facts are not yours' })
  removed!: string[];

  @Field(() => Int, { description: '"Improve with my AI key" uses left today after this one' })
  aiLeftToday!: number;
}

/** One of your jobs a person is linked to, with their relevance for that job. */
@ObjectType('ContactJobDetail')
export class ContactJobDetailModel {
  @Field(() => ID)
  jobId!: string;

  @Field()
  jobTitle!: string;

  @Field()
  company!: string;

  @Field(() => ContactRoleKind)
  roleKind!: ContactRoleKind;

  @Field(() => ContactRoleKind, {
    nullable: true,
    description: 'Your correction of their role for this job; null = what the proof says',
  })
  roleKindByUser!: ContactRoleKind | null;

  @Field(() => RoleDetail)
  roleDetail!: RoleDetail;

  @Field(() => IndicatorLevel)
  roleRelevance!: IndicatorLevel;

  @Field(() => TeamMatch)
  teamMatch!: TeamMatch;

  @Field(() => [ContactReasonModel])
  reasons!: ContactReasonModel[];

  @Field(() => ContactJobState)
  state!: ContactJobState;

  @Field(() => ApplicationStatus, { nullable: true, description: 'Your application, if any' })
  applicationStatus!: ApplicationStatus | null;

  @Field(() => Date, { nullable: true })
  sentAt!: Date | null;

  @Field(() => [OutreachThreadSummaryModel], {
    description: 'Your messages to them about this job; empty when Outreach is off',
  })
  threads!: OutreachThreadSummaryModel[];
}

/** One person across all your jobs: shared proof, and relevance per job. */
@ObjectType('ContactDetail')
export class ContactDetailModel {
  @Field(() => Int)
  id!: number;

  @Field()
  name!: string;

  @Field(() => String, { nullable: true })
  title!: string | null;

  @Field(() => String, { nullable: true })
  email!: string | null;

  @Field(() => String, { nullable: true })
  company!: string | null;

  @Field(() => IndicatorLevel)
  evidenceConfidence!: IndicatorLevel;

  @Field(() => FreshnessLevel)
  freshness!: FreshnessLevel;

  @Field(() => Int)
  freshnessDays!: number;

  @Field(() => [ContactEvidenceModel], { description: 'Shared by all jobs, newest first' })
  evidence!: ContactEvidenceModel[];

  @Field(() => [ContactEmailCheckModel])
  emailChecks!: ContactEmailCheckModel[];

  @Field(() => [ContactJobDetailModel])
  jobs!: ContactJobDetailModel[];

  @Field(() => [SameNameContactModel])
  sameNames!: SameNameContactModel[];

  @Field(() => Date, { nullable: true, description: 'When it will be deleted' })
  keptUntil!: Date | null;
}

/** One LinkedIn profile from a Brave search: shown once, never saved (Brave's terms). */
@ObjectType('LinkedInPerson')
export class LinkedInPersonModel {
  @Field()
  name!: string;

  @Field(() => String, { nullable: true, description: 'The job title in the search result' })
  title!: string | null;

  @Field({ description: 'The public LinkedIn profile (linkedin.com/in/...)' })
  url!: string;

  @Field(() => ContactRoleKind)
  roleKind!: ContactRoleKind;
}

/** What "Find automatically" found, and how many searches are left today. */
@ObjectType('LinkedInSearch')
export class LinkedInSearchModel {
  @Field(() => [LinkedInPersonModel], {
    description:
      'Recruiters and most relevant role first (as in the People list); people already on the job or blocked are left out',
  })
  people!: LinkedInPersonModel[];

  @Field(() => Int, { description: 'Automatic searches left today (UTC day)' })
  left!: number;

  @Field(() => Int, { description: 'Automatic searches allowed per day' })
  limit!: number;
}

/** "Today: 3 / 10" before any search. */
@ObjectType('LinkedInSearchUsage')
export class LinkedInSearchUsageModel {
  @Field(() => Int)
  left!: number;

  @Field(() => Int)
  limit!: number;
}
