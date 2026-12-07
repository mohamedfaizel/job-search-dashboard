import { Field, Float, GraphQLISODateTime, ID, Int, ObjectType } from '@nestjs/graphql';
import { FOLLOW_UP_DAYS } from '../follow-up';
import {
  ApplicationStatus,
  JobMatchStatus,
  JobSource,
  PostingCheck,
  VisaSponsorship,
  Workplace,
} from './enums';

@ObjectType()
export class Company {
  @Field(() => Int)
  id!: number;

  @Field()
  name!: string;

  @Field(() => String, { nullable: true })
  domain!: string | null;

  @Field(() => String, { nullable: true })
  logoUrl!: string | null;
}

@ObjectType()
export class Job {
  @Field(() => ID)
  id!: string;

  @Field(() => String, {
    nullable: true,
    description: 'JobHunter posting id; null for manual jobs',
  })
  externalId!: string | null;

  @Field(() => JobSource)
  source!: JobSource;

  @Field()
  title!: string;

  @Field(() => Company)
  company!: Company;

  @Field(() => String, { nullable: true })
  url!: string | null;

  @Field(() => GraphQLISODateTime)
  postedAt!: Date;

  @Field(() => String, { nullable: true })
  seniority!: string | null;

  @Field(() => String, { nullable: true })
  jobFunction!: string | null;

  @Field(() => [String])
  skills!: string[];

  @Field(() => String, { nullable: true })
  city!: string | null;

  @Field(() => String, { nullable: true })
  location!: string | null;

  @Field(() => String, { nullable: true })
  countryCode!: string | null;

  @Field(() => String, { nullable: true, description: 'ISO 639-1 code, e.g. "de"' })
  language!: string | null;

  @Field(() => Int, { nullable: true })
  salaryMinUsd!: number | null;

  @Field(() => Int, { nullable: true })
  salaryMaxUsd!: number | null;

  @Field({ description: 'True when the salary is an estimate, not stated in the ad' })
  salaryEstimated!: boolean;

  @Field(() => String, { nullable: true, description: 'Job board, e.g. "indeed"' })
  provider!: string | null;

  @Field(() => [String], {
    description: 'Other boards the same job was found on, e.g. ["adzuna", "arbeitsagentur"]',
  })
  alsoOn!: string[];

  @Field(() => Workplace, { nullable: true })
  workplace!: Workplace | null;

  @Field(() => VisaSponsorship, {
    nullable: true,
    description: 'What the ad says about visa sponsorship or relocation help',
  })
  visa!: VisaSponsorship | null;

  @Field(() => String, { nullable: true })
  industry!: string | null;

  @Field(() => String, { nullable: true })
  description!: string | null;

  @Field({
    description:
      '"active", "closed" (JobHunter says so) or "expired" (our still-open check found it closed)',
  })
  postingStatus!: string;

  @Field(() => GraphQLISODateTime, {
    nullable: true,
    description: "When the still-open check last opened the job's link",
  })
  checkedAt!: Date | null;

  @Field(() => PostingCheck, {
    nullable: true,
    description: 'What the last still-open check found',
  })
  lastCheck!: PostingCheck | null;

  @Field(() => String, {
    nullable: true,
    description: 'Why, as a code: NOT_FOUND, SAYS_CLOSED, REDIRECTED, BLOCKED, TIMEOUT…',
  })
  checkReason!: string | null;

  @Field(() => ApplicationStatus, {
    description: 'Where you are with this job. Each user has their own; NONE until you act.',
  })
  applicationStatus!: ApplicationStatus;

  @Field(() => JobMatchStatus, {
    nullable: true,
    description: 'Your resume match for this job, if you asked for one. Each user has their own',
  })
  matchStatus!: JobMatchStatus | null;

  @Field(() => Float, {
    nullable: true,
    description: "Resume-Matcher's ATS score (0-100) for your resume. Null until a match is READY",
  })
  matchScore!: number | null;

  @Field(() => Int, {
    nullable: true,
    description:
      'Fit %: how well your profile resume covers the skills, keywords and title (0-100). No AI. Null without a resume',
  })
  fitScore!: number | null;

  @Field({
    description:
      'True when Fit % is only a guess from the title, because the ad has no text. Shown as "~61%"',
  })
  fitEstimate!: boolean;

  @Field(() => Int, {
    nullable: true,
    description:
      'Apply kit score (0-100): the same score as Fit %, but for the resume Claude wrote for this job. Null until you save a reply',
  })
  applyScore!: number | null;

  @Field(() => String, {
    nullable: true,
    description:
      'Why your skip rules held this job back ("EXCLUDED_TITLE", "GERMAN_LEVEL"). Null when no rule skipped it',
  })
  skipReason!: string | null;

  @Field(() => GraphQLISODateTime)
  createdAt!: Date;

  @Field(() => GraphQLISODateTime)
  updatedAt!: Date;
}

@ObjectType({ description: 'A job on your tracker board' })
export class Application {
  @Field(() => ApplicationStatus)
  status!: ApplicationStatus;

  @Field(() => GraphQLISODateTime, { description: 'When the status last changed' })
  updatedAt!: Date;

  @Field(() => GraphQLISODateTime, {
    nullable: true,
    description: 'When you last marked that you followed up on it',
  })
  followedUpAt!: Date | null;

  @Field({
    description: `Applied, and no change or follow-up for ${FOLLOW_UP_DAYS} days: time to follow up`,
  })
  followUpDue!: boolean;

  @Field(() => Job)
  job!: Job;
}

@ObjectType()
export class JobPage {
  @Field(() => [Job])
  items!: Job[];

  @Field(() => Int)
  total!: number;

  @Field(() => Int)
  page!: number;

  @Field(() => Int)
  pageSize!: number;
}

/** Distinct values per column, used to build the dashboard's filter dropdowns. */
@ObjectType()
export class JobFilterOptions {
  @Field(() => [String])
  companies!: string[];

  @Field(() => [String])
  seniorities!: string[];

  @Field(() => [String])
  jobFunctions!: string[];

  @Field(() => [String])
  skills!: string[];

  @Field(() => [String])
  cities!: string[];

  @Field(() => [String])
  countryCodes!: string[];

  @Field(() => [String])
  languages!: string[];

  @Field(() => [String])
  providers!: string[];

  @Field(() => [String])
  industries!: string[];
}
