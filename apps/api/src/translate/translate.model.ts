import { Field, ID, ObjectType } from '@nestjs/graphql';

@ObjectType({ description: 'A job ad translated into one app language by your AI' })
export class JobTranslationModel {
  @Field(() => ID)
  jobId!: string;

  @Field({ description: '"en" or "de"' })
  language!: string;

  @Field()
  text!: string;
}
