import {
  Field,
  GraphQLISODateTime,
  InputType,
  Int,
  ObjectType,
  registerEnumType,
} from '@nestjs/graphql';
import { IsEnum, IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator';
import { ApiKeyKind } from '../generated/prisma/enums';

registerEnumType(ApiKeyKind, { name: 'ApiKeyKind' });
export { ApiKeyKind };

/** A saved key as the screens see it: never the key itself, only its last 4 characters. */
@ObjectType('ApiKey')
export class ApiKeyModel {
  @Field(() => ApiKeyKind)
  kind!: ApiKeyKind;

  @Field({ description: 'The last 4 characters, e.g. "a9F2".' })
  last4!: string;

  @Field(() => String, { nullable: true, description: 'The AI model to use with this key.' })
  model!: string | null;

  @Field(() => Int, {
    nullable: true,
    description: 'JobHunter credits left, as it last said. The Jobs API: jobs left this month.',
  })
  credits!: number | null;

  @Field(() => Int, {
    nullable: true,
    description: 'The Jobs API: requests left this month, as its last answer said.',
  })
  requestsLeft!: number | null;

  @Field({ description: 'Switched off on My Jobs: "Find jobs" skips this job board for now.' })
  paused!: boolean;

  @Field(() => GraphQLISODateTime)
  updatedAt!: Date;

  @Field(() => Int, {
    nullable: true,
    description: 'JSearch: requests a month your plan allows (200 until you change it).',
  })
  monthlyLimit!: number | null;

  @Field(() => Int, {
    nullable: true,
    description: 'JSearch: requests this app made with the key this month.',
  })
  usedThisMonth!: number | null;

  @Field({ description: 'JSearch: the monthly limit is used up; searches wait for next month.' })
  limitReached!: boolean;
}

@InputType()
export class SaveApiKeyInput {
  @Field(() => ApiKeyKind)
  @IsEnum(ApiKeyKind)
  kind!: ApiKeyKind;

  @Field({ description: 'The key or token. Stored encrypted; it is never shown again.' })
  @IsString()
  @Length(8, 500)
  value!: string;

  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @Length(1, 100)
  model?: string | null;
}

@ObjectType('ApiKeyTest')
export class ApiKeyTestModel {
  @Field({ description: 'True when the service accepted the key.' })
  ok!: boolean;

  @Field(() => Int, {
    nullable: true,
    description: 'JobHunter credits left after the test. The Jobs API: jobs left this month.',
  })
  credits!: number | null;

  @Field(() => String, { nullable: true, description: 'What the service said, when it failed.' })
  error!: string | null;
}

@InputType()
export class SetMonthlyLimitInput {
  @Field(() => ApiKeyKind)
  @IsEnum(ApiKeyKind)
  kind!: ApiKeyKind;

  @Field(() => Int, { nullable: true, description: 'Requests a month. Empty goes back to 200.' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10_000_000)
  limit?: number | null;
}
