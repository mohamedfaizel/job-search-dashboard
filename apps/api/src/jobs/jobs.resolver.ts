import {
  Args,
  GraphQLISODateTime,
  ID,
  Int,
  Mutation,
  Parent,
  Query,
  ResolveField,
  Resolver,
} from '@nestjs/graphql';
import type { SessionUser } from '../auth/auth.decorators';
import { CurrentUser } from '../auth/auth.decorators';
import { germanRequirement } from '../insights/german';
import { CreateJobInput } from './dto/create-job.input';
import { JobsArgs } from './dto/jobs.args';
import { JobsService } from './jobs.service';
import { ApplicationStatus } from './models/enums';
import { FunnelModel } from './models/funnel.model';
import { Application, Job, JobFilterOptions, JobPage } from './models/job.model';
import { JobTrustModel } from './models/trust.model';

/** GraphQL entry points for jobs. Resolvers stay thin; the logic lives in JobsService. */
@Resolver(() => Job)
export class JobsResolver {
  constructor(private readonly jobs: JobsService) {}

  @ResolveField(() => Boolean, {
    description: 'True when the full ad text is saved. Cheap: tables leave the text itself out.',
  })
  hasAd(@Parent() job: Job): boolean {
    return Boolean(job.description?.trim());
  }

  @ResolveField(() => String, {
    nullable: true,
    description:
      'The German level the ad asks for, e.g. "C1", read from its text; "~C1" when only guessed from words like "fließend". Null when it asks for no level.',
  })
  germanLevel(@Parent() job: Job): string | null {
    const german = germanRequirement(job.description ?? null, job.language);
    if (!german.level) return null;
    return german.levelEstimated ? `~${german.level}` : german.level;
  }

  @Query(() => JobPage, { description: 'Jobs for the dashboard table: filter, sort and paginate' })
  jobsPage(@CurrentUser() user: SessionUser, @Args() args: JobsArgs): Promise<JobPage> {
    return this.jobs.findPage(user.id, args);
  }

  @Mutation(() => GraphQLISODateTime, {
    nullable: true,
    description:
      'Call when you open Job posts. Returns the time after which jobs are New for this visit (null on your first visit)',
  })
  startJobsVisit(@CurrentUser() user: SessionUser): Promise<Date | null> {
    return this.jobs.startJobsVisit(user.id);
  }

  @Query(() => Int, {
    description: 'How many jobs you hid yourself (rule-skipped jobs are not counted)',
  })
  hiddenJobCount(@CurrentUser() user: SessionUser): Promise<number> {
    return this.jobs.hiddenCount(user.id);
  }

  @Mutation(() => Boolean, { description: 'Hide a job from your table. Other users still see it.' })
  hideJob(
    @CurrentUser() user: SessionUser,
    @Args('id', { type: () => ID }) id: string,
  ): Promise<boolean> {
    return this.jobs.hide(user.id, id);
  }

  @Mutation(() => Boolean, {
    description:
      'Undo a job you just added by hand or from a link: it leaves your list, and is deleted when nobody else has it.',
  })
  undoAddJob(
    @CurrentUser() user: SessionUser,
    @Args('id', { type: () => ID }) id: string,
  ): Promise<boolean> {
    return this.jobs.undoAdd(user.id, id);
  }

  @Mutation(() => Boolean, { description: 'Show a hidden job in your table again' })
  unhideJob(
    @CurrentUser() user: SessionUser,
    @Args('id', { type: () => ID }) id: string,
  ): Promise<boolean> {
    return this.jobs.unhide(user.id, id);
  }

  @Query(() => Job)
  job(@CurrentUser() user: SessionUser, @Args('id', { type: () => ID }) id: string) {
    return this.jobs.findOne(user.id, id);
  }

  @Query(() => JobTrustModel, {
    description: 'Is this job real? Reposts, age and scam signs, checked without AI',
  })
  jobTrust(@CurrentUser() user: SessionUser, @Args('id', { type: () => ID }) id: string) {
    return this.jobs.trust(user.id, id);
  }

  @Query(() => [Application], { description: 'Your tracker: jobs you saved, applied to, etc.' })
  myApplications(@CurrentUser() user: SessionUser) {
    return this.jobs.applications(user.id);
  }

  @Query(() => FunnelModel, { description: 'Your job search funnel, from your tracker' })
  funnel(@CurrentUser() user: SessionUser): Promise<FunnelModel> {
    return this.jobs.funnel(user.id);
  }

  @Mutation(() => [Application], {
    description: 'Say you followed up on an application. Hides "Follow up?" for another week.',
  })
  markFollowedUp(
    @CurrentUser() user: SessionUser,
    @Args('jobId', { type: () => ID }) jobId: string,
  ) {
    return this.jobs.markFollowedUp(user.id, jobId);
  }

  @Query(() => JobFilterOptions, { description: 'Values to offer in each column filter' })
  jobFilterOptions(@CurrentUser() user: SessionUser): Promise<JobFilterOptions> {
    return this.jobs.filterOptions(user.id);
  }

  // Jobs are shared by every user: anyone can add one, like anyone can import.
  @Mutation(() => Job, { description: 'Add a job by hand' })
  createJob(@CurrentUser() user: SessionUser, @Args('input') input: CreateJobInput) {
    return this.jobs.create(user.id, input);
  }

  @Mutation(() => Job, {
    description: 'Track your progress: Saved, Applied, Interviewing… Only you see your status.',
  })
  updateJobStatus(
    @CurrentUser() user: SessionUser,
    @Args('id', { type: () => ID }) id: string,
    @Args('status', { type: () => ApplicationStatus }) status: ApplicationStatus,
  ) {
    return this.jobs.updateApplicationStatus(user.id, id, status);
  }
}
