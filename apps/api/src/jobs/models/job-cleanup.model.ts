import { Field, GraphQLISODateTime, InputType, Int, ObjectType } from '@nestjs/graphql';
import { IsInt, IsOptional } from 'class-validator';

@ObjectType('JobDeleteImpact', {
  description: 'What deleting these jobs also removes, for the confirm popup. Only your own data.',
})
export class JobDeleteImpact {
  @Field(() => Int, { description: 'Jobs on your list that would be deleted' })
  jobs!: number;

  @Field(() => Int, { description: 'Of those, the ones you never acted on' })
  untouched!: number;

  @Field(() => Int, { description: 'Jobs with a tracker status (Saved, Applied…)' })
  tracked!: number;

  @Field(() => Int, { description: 'Apply kits (resume and cover letter)' })
  kits!: number;

  @Field(() => Int, { description: 'Links to People contacts (the people stay)' })
  contacts!: number;

  @Field(() => Int, { description: 'Outreach message threads written for these jobs' })
  messages!: number;
}

@ObjectType('JobCleanup', { description: 'Settings › Account › Job clean-up' })
export class JobCleanupModel {
  @Field(() => Int, {
    nullable: true,
    description: 'Untouched jobs leave your list after this many days. Null = Off.',
  })
  days!: number | null;

  @Field(() => Int, {
    nullable: true,
    description: 'Jobs skipped by your rules are deleted after this many days. Null = never.',
  })
  skippedDays!: number | null;

  @Field(() => GraphQLISODateTime, { nullable: true, description: 'When the clean-up last ran' })
  lastRunAt!: Date | null;

  @Field(() => Int, { nullable: true, description: 'How many jobs the last run removed' })
  lastRemoved!: number | null;

  @Field(() => Int, { description: 'Jobs the next nightly run would remove, with these settings' })
  dueTonight!: number;

  @Field({ description: 'True until the first clean-up has warned you in the bell' })
  waitsForWarning!: boolean;
}

@InputType()
export class JobCleanupInput {
  @Field(() => Int, { nullable: true, description: '3, 7, 14 or 30. Null = Off.' })
  @IsOptional()
  @IsInt()
  days?: number | null;

  @Field(() => Int, { nullable: true, description: '30, 60 or 90. Null = never.' })
  @IsOptional()
  @IsInt()
  skippedDays?: number | null;
}
