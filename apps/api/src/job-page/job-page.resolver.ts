import { Args, Mutation, Resolver } from '@nestjs/graphql';
import type { SessionUser } from '../auth/auth.decorators';
import { CurrentUser } from '../auth/auth.decorators';
import { JobPageDraftModel } from './job-page.model';
import { JobPageService } from './job-page.service';

@Resolver()
export class JobPageResolver {
  constructor(private readonly pages: JobPageService) {}

  @Mutation(() => JobPageDraftModel, {
    description:
      'Read one job ad page and return its fields for Add a job by hand. Saves nothing by itself.',
  })
  async readJobPage(
    @CurrentUser() user: SessionUser,
    @Args('url') url: string,
  ): Promise<JobPageDraftModel> {
    const { draft, via, aiProblem } = await this.pages.read(user.id, url);
    return { ...draft, via, aiProblem: aiProblem ?? null };
  }
}
