import { Field, Int, ObjectType } from '@nestjs/graphql';

/** One row of the Admin › Queues table: counts only. */
@ObjectType()
export class QueueCountsModel {
  @Field({ description: 'ai, resume-matcher, sync, email or system' })
  queue!: string;

  @Field(() => Int, { description: 'Due now, not started yet' })
  waiting!: number;

  @Field(() => Int)
  running!: number;

  @Field(() => Int, { description: 'Waiting for a later time (a retry, a follow-up date)' })
  delayed!: number;

  @Field(() => Int, { description: 'Given up in the last 24 hours' })
  failed!: number;
}

/**
 * A job that was given up. Its type, a short error code and when it failed: never its payload,
 * its user or the error text (which can quote user data).
 */
@ObjectType()
export class FailedJobModel {
  @Field(() => Int)
  id!: number;

  @Field({ description: 'The job type, e.g. "apply-kits"' })
  kind!: string;

  @Field()
  queue!: string;

  @Field({ description: 'An upper-case code from the error, or ERROR' })
  code!: string;

  @Field()
  failedAt!: Date;
}

/** Admin › Queues: is background work moving? */
@ObjectType()
export class AdminQueuesModel {
  @Field({
    description: 'How jobs reach the workers: always bullmq (the Postgres queue was retired)',
  })
  driver!: string;

  @Field()
  redisOk!: boolean;

  @Field(() => Int, { nullable: true, description: 'Redis memory used, in percent' })
  redisMemory!: number | null;

  @Field(() => Int, { description: 'Seconds the oldest due job has been waiting (0 = none)' })
  lagSeconds!: number;

  @Field(() => Int, { description: 'Workers with a heartbeat in the last 60 seconds' })
  workers!: number;

  @Field(() => Date, { nullable: true, description: 'The newest worker heartbeat' })
  lastBeatAt!: Date | null;

  @Field({ description: 'True when no worker beat for 60 s or the lag is over 5 minutes' })
  alarm!: boolean;

  @Field(() => [QueueCountsModel])
  queues!: QueueCountsModel[];

  @Field(() => [FailedJobModel], { description: 'The 20 newest given-up jobs of the last 24 h' })
  failed!: FailedJobModel[];
}
