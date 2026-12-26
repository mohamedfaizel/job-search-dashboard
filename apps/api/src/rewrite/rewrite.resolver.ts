import { Args, ID, Int, Mutation, Query, Resolver } from '@nestjs/graphql';
import type { SessionUser } from '../auth/auth.decorators';
import { CurrentUser } from '../auth/auth.decorators';
import { FormAnswerModel, RewriteModel } from './rewrite.model';
import { RewriteService } from './rewrite.service';

@Resolver()
export class RewriteResolver {
  constructor(private readonly rewrites: RewriteService) {}

  @Query(() => RewriteModel, {
    nullable: true,
    description: 'The "Rewrite my resume" changes of this job, or null when it has none',
  })
  jobRewrite(
    @CurrentUser() user: SessionUser,
    @Args('jobId', { type: () => ID }) jobId: string,
  ): Promise<RewriteModel | null> {
    return this.rewrites.forJob(user.id, jobId);
  }

  @Query(() => String, {
    description: 'The "Rewrite my resume" prompt for your own AI chat (no key needed)',
  })
  rewritePrompt(
    @CurrentUser() user: SessionUser,
    @Args('jobId', { type: () => ID }) jobId: string,
  ): Promise<string> {
    return this.rewrites.prompt(user.id, jobId);
  }

  @Mutation(() => RewriteModel, {
    description:
      "Rewrites this job's resume from your master resume with your AI key: only some lines change, and you keep or undo each",
  })
  rewriteResume(
    @CurrentUser() user: SessionUser,
    @Args('jobId', { type: () => ID }) jobId: string,
  ): Promise<RewriteModel> {
    return this.rewrites.rewrite(user.id, jobId);
  }

  @Mutation(() => RewriteModel, {
    description: 'Reads the changes list your AI chat sent for this job (pasted)',
  })
  saveRewriteReply(
    @CurrentUser() user: SessionUser,
    @Args('jobId', { type: () => ID }) jobId: string,
    @Args('text') text: string,
  ): Promise<RewriteModel> {
    return this.rewrites.saveReply(user.id, jobId, text);
  }

  @Mutation(() => RewriteModel, {
    description: 'Keeps (✓) or undoes (✕) one change, by its line; without a line, all of them',
  })
  chooseRewrite(
    @CurrentUser() user: SessionUser,
    @Args('jobId', { type: () => ID }) jobId: string,
    @Args('keep') keep: boolean,
    @Args('line', { type: () => Int, nullable: true }) line: number | null,
  ): Promise<RewriteModel> {
    return this.rewrites.choose(user.id, jobId, line ?? null, keep);
  }

  @Mutation(() => RewriteModel, {
    description:
      'Your own wording for one line of the resume (by its line in your master resume), kept at once',
  })
  editRewriteLine(
    @CurrentUser() user: SessionUser,
    @Args('jobId', { type: () => ID }) jobId: string,
    @Args('line', { type: () => Int }) line: number,
    @Args('text') text: string,
  ): Promise<RewriteModel> {
    return this.rewrites.edit(user.id, jobId, line, text);
  }

  @Mutation(() => FormAnswerModel, {
    description:
      'Answers one question from a real application form: your profile or saved answers first (free), else one short AI answer, saved for next time',
  })
  answerFormQuestion(
    @CurrentUser() user: SessionUser,
    @Args('jobId', { type: () => ID }) jobId: string,
    @Args('question') question: string,
  ): Promise<FormAnswerModel> {
    return this.rewrites.answer(user.id, jobId, question);
  }
}
