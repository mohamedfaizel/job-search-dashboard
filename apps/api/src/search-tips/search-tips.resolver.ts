import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import type { SessionUser } from '../auth/auth.decorators';
import { CurrentUser } from '../auth/auth.decorators';
import { SearchTipAnswerInput, SearchTipModel } from './search-tips.model';
import { SearchTipsService } from './search-tips.service';

/** Only the logged-in user's own jobs and searches: the id comes from the session. */
@Resolver()
export class SearchTipsResolver {
  constructor(private readonly tips: SearchTipsService) {}

  @Query(() => [SearchTipModel], {
    description: 'Search tuner: changes to your searches, learnt from the jobs you hid',
  })
  searchTips(@CurrentUser() user: SessionUser): Promise<SearchTipModel[]> {
    return this.tips.tips(user.id);
  }

  @Mutation(() => Boolean, {
    description: 'Yes adds the rule to Jobs I never want and every saved search; no is remembered',
  })
  answerSearchTip(
    @CurrentUser() user: SessionUser,
    @Args('input') input: SearchTipAnswerInput,
  ): Promise<boolean> {
    return this.tips.answer(user.id, input.kind, input.value, input.accept);
  }
}
