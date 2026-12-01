import { Field, ObjectType } from '@nestjs/graphql';
import { Workplace } from '../jobs/models/enums';

@ObjectType({ description: 'A job read from one web page, ready for the Add-a-job-by-hand form' })
export class JobPageDraftModel {
  @Field()
  title!: string;

  @Field()
  companyName!: string;

  @Field({ description: 'The page link after redirects' })
  url!: string;

  @Field(() => String, { nullable: true })
  city!: string | null;

  @Field(() => String, { nullable: true })
  countryCode!: string | null;

  @Field(() => Workplace, { nullable: true })
  workplace!: Workplace | null;

  @Field(() => String, { nullable: true })
  description!: string | null;

  @Field({
    description:
      'JOB_INFO: built into the page (no AI cost). AI: read by your AI key. PAGE: read from the page itself, without AI (title or company may be empty).',
  })
  via!: string;

  @Field(() => String, {
    nullable: true,
    description: 'Why your AI key failed, when the free reading took over',
  })
  aiProblem?: string | null;
}
