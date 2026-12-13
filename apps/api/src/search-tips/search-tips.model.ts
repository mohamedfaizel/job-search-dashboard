import { Field, InputType, Int, ObjectType } from '@nestjs/graphql';
import { IsIn, IsString, MaxLength } from 'class-validator';

@ObjectType('SearchTip', {
  description: 'Search tuner: a change to your searches, learnt from the jobs you hid (no AI)',
})
export class SearchTipModel {
  @Field({ description: 'TITLE_WORD (skip titles with `value`) or FLUENT_GERMAN' })
  kind!: string;

  @Field({ description: 'The title word, lower case. Empty for FLUENT_GERMAN' })
  value!: string;

  @Field(() => Int, { description: 'Jobs like this you hid' })
  hidden!: number;

  @Field(() => Int, { description: 'All your jobs like this' })
  total!: number;
}

@InputType()
export class SearchTipAnswerInput {
  @Field()
  @IsIn(['TITLE_WORD', 'FLUENT_GERMAN'])
  kind!: string;

  @Field()
  @IsString()
  @MaxLength(60)
  value!: string;

  @Field({ description: 'True adds the rule; false means "don\'t ask again"' })
  accept!: boolean;
}
