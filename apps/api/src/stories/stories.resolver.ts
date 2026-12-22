import { Args, Int, Mutation, Query, Resolver } from '@nestjs/graphql';
import type { SessionUser } from '../auth/auth.decorators';
import { CurrentUser } from '../auth/auth.decorators';
import { StoriesService } from './stories.service';
import { StoryDraftModel, StoryInput, StoryModel } from './story.model';

@Resolver()
export class StoriesResolver {
  constructor(private readonly service: StoriesService) {}

  @Query(() => [StoryModel], { description: 'Your story bank, the story changed last first' })
  stories(@CurrentUser() user: SessionUser): Promise<StoryModel[]> {
    return this.service.list(user.id);
  }

  @Query(() => [StoryDraftModel], {
    description:
      'Story ideas from your achievements and resume lines with numbers that no story tells yet. Free, nothing saved',
  })
  storyDrafts(
    @CurrentUser() user: SessionUser,
    @Args('dismissed', { type: () => [String], defaultValue: [] }) dismissed: string[],
  ): Promise<StoryDraftModel[]> {
    return this.service.drafts(user.id, dismissed);
  }

  @Mutation(() => StoryDraftModel, {
    description:
      'A full STAR draft for one line: by your AI when you have a key, else the free draft. Not saved',
  })
  draftStory(
    @CurrentUser() user: SessionUser,
    @Args('line') line: string,
  ): Promise<StoryDraftModel> {
    return this.service.draft(user.id, line);
  }

  @Mutation(() => StoryModel, { description: 'Adds a story (no id) or changes one (with its id)' })
  saveStory(
    @CurrentUser() user: SessionUser,
    @Args('input') input: StoryInput,
  ): Promise<StoryModel> {
    return this.service.save(user.id, input);
  }

  @Mutation(() => Int, { description: 'Deletes a story. Returns its id' })
  deleteStory(
    @CurrentUser() user: SessionUser,
    @Args('id', { type: () => Int }) id: number,
  ): Promise<number> {
    return this.service.remove(user.id, id);
  }
}
