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
