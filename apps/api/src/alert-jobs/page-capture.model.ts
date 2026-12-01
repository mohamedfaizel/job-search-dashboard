import { Field, ID, ObjectType } from '@nestjs/graphql';
import { JobPageDraftModel } from '../job-page/job-page.model';

@ObjectType({ description: 'What the "+ Job Hunter" button did with a page' })
export class PageCaptureModel {
  @Field(() => ID, { nullable: true, description: 'Null when the job still needs a check' })
  jobId!: string | null;

  @Field()
  title!: string;

  @Field()
  company!: string;

  @Field({
    description:
      'COMPLETED: an email job got its full ad. ADDED: a new job. ALREADY: it was on your list. NEEDS_CHECK: not saved, the title or company was not found (see draft)',
  })
  outcome!: string;

  @Field({
    description:
      'JOB_INFO (built into the page), AI (your AI key), PAGE (read from the page itself, no AI) or TEXT (the page text as it is)',
  })
  via!: string;

  @Field({ description: 'True when one of your rules hid it (title words or German level)' })
  skipped!: boolean;

  @Field(() => String, {
    nullable: true,
    description: 'Why your AI key failed, when the free reading took over',
  })
  aiProblem?: string | null;

  @Field(() => JobPageDraftModel, {
    nullable: true,
    description: 'NEEDS_CHECK: what was found, for the form',
  })
  draft?: JobPageDraftModel | null;
}
