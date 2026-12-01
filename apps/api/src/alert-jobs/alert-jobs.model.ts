import { Field, GraphQLISODateTime, Int, ObjectType } from '@nestjs/graphql';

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

  @Field({ description: 'At 8:00 the bell says how many jobs need Claude in Chrome' })
  chromeReminder!: boolean;

  @Field(() => [AlertSenderModel])
  senders!: AlertSenderModel[];

  @Field(() => Int, { description: 'Jobs your rules skipped, waiting under Hidden for 30 days' })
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
  @Field(() => Int, { description: 'Link-only alert jobs that still need Claude in Chrome' })
  total!: number;

  @Field(() => [ChromeJobModel], { description: 'The next prompt: up to 10 of them' })
  batch!: ChromeJobModel[];
}

@ObjectType()
export class ChromeReplyModel {
  @Field(() => Int, { description: 'Jobs given their full ad' })
  completed!: number;

  @Field(() => Int, { description: 'Jobs the page said are closed (moved to Expired)' })
  closed!: number;

  @Field(() => Int, { description: 'Pages that asked for a login or a captcha' })
  blocked!: number;

  @Field(() => Int, { description: 'Completed jobs your rules skipped' })
  skipped!: number;

  @Field(() => Int, { description: 'Lines for no job of yours, or that could not be read' })
  ignored!: number;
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
