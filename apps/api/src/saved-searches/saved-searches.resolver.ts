import { Args, Int, Mutation, Query, Resolver } from '@nestjs/graphql';
import type { SessionUser } from '../auth/auth.decorators';
import { CurrentUser } from '../auth/auth.decorators';
import { SyncJobsResult } from '../sync/sync.input';
import { AutopilotService } from './autopilot.service';
import {
  AutopilotInput,
  ImportBudget,
  SavedSearch,
  SavedSearchInput,
  ScheduleInput,
  SyncRunModel,
} from './saved-search.model';
import { SavedSearchesService } from './saved-searches.service';
import { SchedulerService } from './scheduler.service';

// Everyone has their own saved searches; their JobHunter imports use their own token.
@Resolver(() => SavedSearch)
export class SavedSearchesResolver {
  constructor(
    private readonly service: SavedSearchesService,
    private readonly scheduler: SchedulerService,
    private readonly autopilot: AutopilotService,
  ) {}

  @Mutation(() => SavedSearch, { description: "Save a saved search's Autopilot rules" })
  setSavedSearchAutopilot(
    @CurrentUser() user: SessionUser,
    @Args('id', { type: () => Int }) id: number,
    @Args('input') input: AutopilotInput,
  ): Promise<SavedSearch> {
    return this.service.setAutopilot(user.id, id, input);
  }

  @Mutation(() => [SavedSearch], {
    description:
      'Settings › Apply kits: write cover letters and form answers by themselves, for all your saved searches',
  })
  setKitWrites(
    @CurrentUser() user: SessionUser,
    @Args('cover', { type: () => Boolean, nullable: true }) cover?: boolean | null,
    @Args('answers', { type: () => Boolean, nullable: true }) answers?: boolean | null,
  ): Promise<SavedSearch[]> {
    return this.service.setKitWrites(user.id, cover ?? undefined, answers ?? undefined);
  }

  @Mutation(() => Boolean, {
    description: 'Undo one Autopilot run (bell): its jobs leave the queue and show again',
  })
  undoAutopilot(
    @CurrentUser() user: SessionUser,
    @Args('notificationId', { type: () => Int }) notificationId: number,
  ): Promise<boolean> {
    return this.autopilot.undo(user.id, notificationId);
  }

  @Query(() => ImportBudget, {
    description: "Today's credits you used against the daily limit (Admin › Limits)",
  })
  importBudget(@CurrentUser() user: SessionUser): Promise<ImportBudget> {
    return this.scheduler.budget(user.id);
  }

  @Mutation(() => SavedSearch, { description: 'Turn scheduled runs of a saved search on or off' })
  setSavedSearchSchedule(
    @CurrentUser() user: SessionUser,
    @Args('id', { type: () => Int }) id: number,
    @Args('input') input: ScheduleInput,
  ): Promise<SavedSearch> {
    return this.service.setSchedule(user.id, id, input.schedule, input.runAt);
  }

  @Query(() => [SavedSearch], {
    description: 'Your saved searches, by name, with their last import',
  })
  savedSearches(@CurrentUser() user: SessionUser): Promise<SavedSearch[]> {
    return this.service.list(user.id);
  }

  @Query(() => [SyncRunModel], { description: 'Past imports, newest first' })
  syncRuns(
    @CurrentUser() user: SessionUser,
    @Args('limit', { type: () => Int, defaultValue: 20 }) limit: number,
    @Args('savedSearchId', { type: () => Int, nullable: true }) savedSearchId?: number,
  ): Promise<SyncRunModel[]> {
    return this.service.history(
      user.id,
      Math.min(Math.max(limit, 1), 100),
      savedSearchId ?? undefined,
    );
  }

  @Mutation(() => SavedSearch)
  createSavedSearch(
    @CurrentUser() user: SessionUser,
    @Args('input') input: SavedSearchInput,
  ): Promise<SavedSearch> {
    return this.service.create(user.id, input);
  }

  @Mutation(() => SavedSearch)
  updateSavedSearch(
    @CurrentUser() user: SessionUser,
    @Args('id', { type: () => Int }) id: number,
    @Args('input') input: SavedSearchInput,
  ): Promise<SavedSearch> {
    return this.service.update(user.id, id, input);
  }

  @Mutation(() => Boolean, { description: 'Delete a saved search. Its past imports stay.' })
  deleteSavedSearch(
    @CurrentUser() user: SessionUser,
    @Args('id', { type: () => Int }) id: number,
  ): Promise<boolean> {
    return this.service.remove(user.id, id);
  }

  @Mutation(() => SyncJobsResult, {
    description: 'Fetch the pages an import left (Import history > Continue)',
  })
  continueImport(
    @CurrentUser() user: SessionUser,
    @Args('runId', { type: () => Int }) runId: number,
  ): Promise<SyncJobsResult> {
    return this.service.continueRun(user.id, runId);
  }

  @Mutation(() => SyncJobsResult, { description: 'Import from JobHunter with a saved search' })
  async runSavedSearch(
    @CurrentUser() user: SessionUser,
    @Args('id', { type: () => Int }) id: number,
    @Args('resume', { defaultValue: false, description: 'Continue its last import instead' })
    resume: boolean,
  ): Promise<SyncJobsResult> {
    const startedAt = new Date();
    const result = await this.service.run(user.id, id, resume);
    if (result.created > 0) await this.autopilot.afterRun(user.id, id, startedAt);
    return result;
  }
}
