import { Args, ID, Int, Mutation, Query, Resolver } from '@nestjs/graphql';
import type { SessionUser } from '../auth/auth.decorators';
import { CurrentUser } from '../auth/auth.decorators';
import { JobRemovalService } from './job-removal.service';
import { JobCleanupInput, JobCleanupModel, JobDeleteImpact } from './models/job-cleanup.model';

/** Deleting jobs from your list, and the clean-up settings. Logic lives in JobRemovalService. */
@Resolver()
export class JobRemovalResolver {
  constructor(private readonly removal: JobRemovalService) {}

  @Query(() => JobDeleteImpact, {
    description: 'What deleting these jobs would also remove (status, kits, contact links)',
  })
  jobDeleteImpact(
    @CurrentUser() user: SessionUser,
    @Args('ids', { type: () => [ID] }) ids: string[],
  ): Promise<JobDeleteImpact> {
    return this.removal.impact(user.id, ids);
  }

  @Mutation(() => Int, {
    description:
      'Delete jobs from your list for good, with your data for them. Searches skip them for 90 days. Returns how many were deleted.',
  })
  deleteJobs(
    @CurrentUser() user: SessionUser,
    @Args('ids', { type: () => [ID] }) ids: string[],
  ): Promise<number> {
    return this.removal.remove(user.id, ids);
  }

  @Query(() => JobCleanupModel, { description: 'Your job clean-up settings' })
  jobCleanup(@CurrentUser() user: SessionUser): Promise<JobCleanupModel> {
    return this.removal.settings(user.id);
  }

  @Mutation(() => JobCleanupModel, { description: 'Change your job clean-up settings' })
  setJobCleanup(
    @CurrentUser() user: SessionUser,
    @Args('input') input: JobCleanupInput,
  ): Promise<JobCleanupModel> {
    return this.removal.setSettings(user.id, input);
  }
}
