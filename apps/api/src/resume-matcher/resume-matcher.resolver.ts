import { ForbiddenException } from '@nestjs/common';
import { Args, ID, Mutation, Query, Resolver } from '@nestjs/graphql';
import type { SessionUser } from '../auth/auth.decorators';
import { CurrentUser } from '../auth/auth.decorators';
import { apiError } from '../common/api-error';
import { SettingsService } from '../settings/settings.service';
import { JobMatchService } from './job-match.service';
import {
  JobMatchModel,
  MatcherResumeModel,
  ResumeMatcherStatusModel,
  TailoredResumeModel,
} from './resume-matcher.model';
import { ResumeMatcherService } from './resume-matcher.service';
import { ResumeSyncService } from './resume-sync.service';
import { TailorService } from './tailor.service';

/** Any logged-in user may use these; the global AuthGuard already rejects anonymous requests. */
@Resolver(() => ResumeMatcherStatusModel)
export class ResumeMatcherResolver {
  constructor(
    private readonly resumeMatcher: ResumeMatcherService,
    private readonly resumeSync: ResumeSyncService,
    private readonly jobMatches: JobMatchService,
    private readonly tailor: TailorService,
    private readonly settings: SettingsService,
  ) {}

  @Query(() => Boolean, {
    description:
      'False when an admin switched the AI score off (Admin › Limits): its tab and score are hidden',
  })
  aiScoreEnabled(): Promise<boolean> {
    return this.settings.aiScoreOn();
  }

  /** New AI scores and tailoring stop while an admin has the AI score switched off. */
  private async assertAiScoreOn(): Promise<void> {
    if (!(await this.settings.aiScoreOn())) {
      throw apiError(
        ForbiddenException,
        'AI_SCORE_OFF',
        'The AI score is switched off by an admin for now.',
      );
    }
  }

  @Query(() => ResumeMatcherStatusModel)
  resumeMatcherStatus(
    @CurrentUser() user: SessionUser,
    @Args('checkAi', {
      defaultValue: false,
      description: 'Also send a test message to your AI with your key (costs a fraction of a cent)',
    })
    checkAi: boolean,
  ): Promise<ResumeMatcherStatusModel> {
    return this.resumeMatcher.getStatus(user.id, checkAi, user.role === 'ADMIN');
  }

  @Query(() => MatcherResumeModel, {
    description: "Your master resume's copy in Resume-Matcher, which jobs are matched against",
  })
  myMatcherResume(@CurrentUser() user: SessionUser): Promise<MatcherResumeModel> {
    return this.resumeSync.get(user.id);
  }

  @Mutation(() => MatcherResumeModel, {
    description:
      'Send your uploaded resume file to Resume-Matcher, replacing the previous copy. Its AI reads it, which can take a minute',
  })
  syncResumeToMatcher(@CurrentUser() user: SessionUser): Promise<MatcherResumeModel> {
    return this.resumeSync.sync(user.id);
  }

  @Query(() => JobMatchModel, {
    nullable: true,
    description: 'Your resume match for one job. Null if you never matched it',
  })
  jobMatch(
    @CurrentUser() user: SessionUser,
    @Args('jobId', { type: () => ID }) jobId: string,
  ): Promise<JobMatchModel | null> {
    return this.jobMatches.get(user.id, jobId);
  }

  @Mutation(() => JobMatchModel, {
    description:
      'Score your resume against a job with Resume-Matcher. Returns at once as PENDING; poll jobMatch until READY or FAILED (a minute or two). Uses AI credits',
  })
  async matchJob(
    @CurrentUser() user: SessionUser,
    @Args('jobId', { type: () => ID }) jobId: string,
  ): Promise<JobMatchModel> {
    await this.assertAiScoreOn();
    return this.jobMatches.start(user.id, jobId);
  }

  @Query(() => TailoredResumeModel, {
    nullable: true,
    description: 'Your tailored resume for one job. Null if you never tailored it',
  })
  tailoredResume(
    @CurrentUser() user: SessionUser,
    @Args('jobId', { type: () => ID }) jobId: string,
  ): Promise<TailoredResumeModel | null> {
    return this.tailor.get(user.id, jobId);
  }

  @Mutation(() => TailoredResumeModel, {
    description:
      'Have Resume-Matcher rewrite your resume for a job and write a cover letter. Returns at once as PENDING; poll tailoredResume until READY or FAILED. Uses AI credits',
  })
  async tailorResume(
    @CurrentUser() user: SessionUser,
    @Args('jobId', { type: () => ID }) jobId: string,
  ): Promise<TailoredResumeModel> {
    await this.assertAiScoreOn();
    return this.tailor.start(user.id, jobId);
  }
}
