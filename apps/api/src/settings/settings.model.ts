import { Field, InputType, Int, ObjectType, registerEnumType } from '@nestjs/graphql';
import { IsBoolean, IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import { PeopleRollout, SignupMode } from '../generated/prisma/client';

registerEnumType(SignupMode, { name: 'SignupMode' });
registerEnumType(PeopleRollout, { name: 'PeopleRollout' });

export enum InviteStateModel {
  ACTIVE = 'ACTIVE',
  EXPIRED = 'EXPIRED',
  USED_UP = 'USED_UP',
}
registerEnumType(InviteStateModel, { name: 'InviteState' });

/** Admin › Sign-up & access and Limits. */
@ObjectType('AppSettings')
export class AppSettingsModel {
  @Field(() => SignupMode)
  signupMode!: SignupMode;

  @Field(() => Int, { description: 'Per user and day: scheduled runs stop before going over it' })
  dailyCreditCap!: number;

  @Field(() => Int, { description: 'The most saved searches one user can keep' })
  maxSavedSearches!: number;

  @Field({ description: 'Saved searches run on their schedule' })
  schedulerOn!: boolean;

  @Field({ description: 'The nightly "still open?" check runs' })
  stillOpenOn!: boolean;

  @Field({ description: "Key pool: a user's first token request gets a free key at once" })
  poolAutoApprove!: boolean;

  @Field({ description: 'The AI score tab (Resume-Matcher) shows, and new AI scores can run' })
  aiScoreOn!: boolean;

  @Field(() => Int, { description: 'Key pool: credits each user may spend with a lent key' })
  poolKeyLimit!: number;

  @Field(() => Int, {
    description: 'Key pool: hours a user waits before the key is given (0 = at once)',
  })
  poolWaitHours!: number;

  @Field(() => PeopleRollout, {
    description: 'Who can use People Intelligence: OFF, ADMINS, ALLOWLIST or EVERYONE',
  })
  peopleRollout!: PeopleRollout;

  @Field(() => PeopleRollout, {
    description: 'Who can use Outreach (saved messages, follow-ups); People must be on too',
  })
  outreachRollout!: PeopleRollout;

  @Field(() => PeopleRollout, {
    description: 'Who can send approved outreach emails with Gmail; starts OFF, needs Outreach',
  })
  gmailSendRollout!: PeopleRollout;

  @Field(() => Int, {
    description: 'AI jobs one user may have running at once, across every worker',
  })
  aiRunningPerUser!: number;

  @Field(() => Int, { description: 'AI jobs one user may have waiting (then TOO_MANY_JOBS)' })
  waitingJobsPerUser!: number;

  @Field({ description: 'SCHEDULER_ENABLED=false in .env keeps the scheduler off anyway' })
  schedulerOffInEnv!: boolean;

  @Field({ description: 'STILL_OPEN_CHECK_ENABLED=false in .env keeps the check off anyway' })
  stillOpenOffInEnv!: boolean;

  @Field({
    description:
      'True until PEOPLE_EVERYONE_UNLOCKED=true: People for everyone and Outreach beyond admins are refused',
  })
  peopleLocked!: boolean;
}

/** Only the fields you send change. */
@InputType()
export class UpdateAppSettingsInput {
  @Field(() => SignupMode, { nullable: true })
  @IsOptional()
  @IsIn(Object.values(SignupMode))
  signupMode?: SignupMode;

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100_000)
  dailyCreditCap?: number;

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000)
  maxSavedSearches?: number;

  @Field({ nullable: true })
  @IsOptional()
  @IsBoolean()
  schedulerOn?: boolean;

  @Field({ nullable: true })
  @IsOptional()
  @IsBoolean()
  stillOpenOn?: boolean;

  @Field({ nullable: true })
  @IsOptional()
  @IsBoolean()
  poolAutoApprove?: boolean;

  @Field({ nullable: true })
  @IsOptional()
  @IsBoolean()
  aiScoreOn?: boolean;

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  poolKeyLimit?: number;

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(168)
  poolWaitHours?: number;

  @Field(() => PeopleRollout, { nullable: true })
  @IsOptional()
  @IsIn(Object.values(PeopleRollout))
  peopleRollout?: PeopleRollout;

  @Field(() => PeopleRollout, { nullable: true })
  @IsOptional()
  @IsIn(Object.values(PeopleRollout))
  outreachRollout?: PeopleRollout;

  @Field(() => PeopleRollout, { nullable: true })
  @IsOptional()
  @IsIn(Object.values(PeopleRollout))
  gmailSendRollout?: PeopleRollout;

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(20)
  aiRunningPerUser?: number;

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(500)
  waitingJobsPerUser?: number;
}

@ObjectType('Invite')
export class InviteModel {
  @Field(() => Int)
  id!: number;

  @Field({ description: 'Goes in the link: /signup?invite=<token>' })
  token!: string;

  @Field()
  createdAt!: Date;

  @Field(() => Date, { nullable: true, description: 'Null = never expires' })
  expiresAt!: Date | null;

  @Field(() => Int, { nullable: true, description: 'Null = any number of times' })
  maxUses!: number | null;

  @Field(() => Int)
  uses!: number;

  @Field(() => InviteStateModel)
  state!: InviteStateModel;
}

@InputType()
export class CreateInviteInput {
  @Field(() => Int, { nullable: true, description: 'Null = never expires' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(365)
  expiresInDays?: number | null;

  @Field(() => Int, { nullable: true, description: 'Null = any number of times' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000)
  maxUses?: number | null;
}
