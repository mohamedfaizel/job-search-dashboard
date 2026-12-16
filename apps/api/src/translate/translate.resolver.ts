import { Args, ID, Mutation, Query, Resolver } from '@nestjs/graphql';
import type { SessionUser } from '../auth/auth.decorators';
import { CurrentUser } from '../auth/auth.decorators';
import { JobTranslationModel } from './translate.model';
import { TranslateService } from './translate.service';

/** Only the logged-in user's own translations: the id comes from the session. */
@Resolver()
export class TranslateResolver {
  constructor(private readonly translations: TranslateService) {}

  @Query(() => JobTranslationModel, {
    nullable: true,
    description: 'The saved AI translation of a job ad, or null',
  })
  jobTranslation(
    @CurrentUser() user: SessionUser,
    @Args('jobId', { type: () => ID }) jobId: string,
    @Args('language') language: string,
  ): Promise<JobTranslationModel | null> {
    return this.translations.saved(user.id, jobId, language);
  }

  @Mutation(() => JobTranslationModel, {
    description: 'Translates a job ad into "en" or "de" with your AI, once (then it is saved)',
  })
  translateJob(
    @CurrentUser() user: SessionUser,
    @Args('jobId', { type: () => ID }) jobId: string,
    @Args('language') language: string,
  ): Promise<JobTranslationModel> {
    return this.translations.translate(user.id, jobId, language);
  }
}
