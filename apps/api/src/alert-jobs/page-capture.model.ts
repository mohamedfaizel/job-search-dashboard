import { Field, ID, ObjectType } from '@nestjs/graphql';

@ObjectType({ description: 'What the "+ Job Hunter" button did with a page' })
export class PageCaptureModel {
  @Field(() => ID)
  jobId!: string;

  @Field()
  title!: string;

  @Field()
  company!: string;

  @Field({
    description:
      'COMPLETED: an email job got its full ad. ADDED: a new job. ALREADY: it was on your list',
  })
  outcome!: string;

  @Field({
    description:
      'JOB_INFO (built into the page), AI (your AI key) or TEXT (the page text as it is)',
  })
  via!: string;

  @Field({ description: 'True when one of your rules hid it (title words or German level)' })
  skipped!: boolean;
}
