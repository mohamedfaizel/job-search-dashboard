import { Field, GraphQLISODateTime, InputType, Int, ObjectType } from '@nestjs/graphql';
import { ArrayMaxSize, IsBoolean, IsString, MaxLength } from 'class-validator';
import { NEVER_MAX_LENGTH, NEVER_MAX_WORDS } from './alert-match';

@ObjectType()
export class AlertSenderModel {
  @Field({ description: 'Our id for the board, e.g. "stepstone"' })
  board!: string;

  @Field()
  name!: string;

  @Field({ description: "False when you switched this board's alert emails off" })
  on!: boolean;

  @Field(() => Int, { description: 'Jobs on your list that came from its alert emails' })
  jobs!: number;
}

@ObjectType()
export class AlertJobsModel {
  @Field({ description: 'Settings › Gmail: add the jobs in job alert emails to Job posts' })
  on!: boolean;

  @Field({ description: 'At 8:00 the bell says how many jobs need one click' })
  chromeReminder!: boolean;

  @Field(() => [AlertSenderModel])
  senders!: AlertSenderModel[];

  @Field(() => Int, {
    description:
      'Jobs your rules skipped, waiting under Hidden until your skipped-jobs days pass (60 unless you changed it)',
  })
  skipped!: number;

  @Field(() => GraphQLISODateTime, { nullable: true })
  checkedAt!: Date | null;
}

@ObjectType()
export class AlertRunModel {
  @Field(() => Int)
  mails!: number;

  @Field(() => Int, { description: 'Jobs new on your list' })
  added!: number;

  @Field(() => Int, { description: 'Jobs given their full ad from a free source' })
  completed!: number;

  @Field(() => Int, { description: 'Jobs your rules skipped' })
  skipped!: number;

  @Field(() => [String])
  warnings!: string[];
}

@ObjectType()
export class ChromeJobModel {
  @Field({ description: 'Short code that ties the reply line to this job, e.g. "js-8f2a"' })
  ref!: string;

  @Field()
  jobId!: string;

  @Field({ description: "The alert email's link to the job page" })
  url!: string;

  @Field()
  title!: string;

  @Field()
  company!: string;
}

@ObjectType()
export class ChromeJobsModel {
  @Field(() => Int, { description: 'Link-only alert jobs that still need one click' })
  total!: number;

  @Field(() => [ChromeJobModel], { description: 'The first 10 of them, oldest first' })
  batch!: ChromeJobModel[];
}

@ObjectType()
export class AlertSetupModel {
  @Field({ description: 'Our id for the board, e.g. "stepstone"' })
  board!: string;

  @Field()
  name!: string;

  @Field(() => Int, { description: "This search's alert emails from the board found in Gmail" })
  emails!: number;

  @Field(() => Int, { description: 'Jobs on your list from those emails' })
  jobs!: number;

  @Field({ description: "The board's own search with the titles and city filled in" })
  url!: string;
}

@ObjectType()
export class WatchSuggestionModel {
  @Field(() => Int)
  companyId!: number;

  @Field()
  company!: string;

  @Field({ description: 'Its career page, e.g. "greenhouse:zalando"' })
  board!: string;

  @Field(() => Int, { description: 'Jobs of this company that came from your job alerts' })
  jobs!: number;
}

@ObjectType({ description: 'Profile › Jobs I never want' })
export class SkipRulesModel {
  @Field(() => [String], {
    description: 'Title words that skip a job from your alert emails, for every saved search',
  })
  words!: string[];

  @Field({ description: 'Skip jobs that ask for more German than your level in Languages' })
  skipGerman!: boolean;
}

@InputType()
export class SkipRulesInput {
  @Field(() => [String])
  @IsString({ each: true })
  @MaxLength(NEVER_MAX_LENGTH, { each: true })
  @ArrayMaxSize(NEVER_MAX_WORDS)
  words!: string[];

  @Field()
  @IsBoolean()
  skipGerman!: boolean;
}
