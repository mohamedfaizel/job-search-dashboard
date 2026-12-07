import { Args, Int, Mutation, Query, Resolver } from '@nestjs/graphql';
import type { SessionUser } from '../../auth/auth.decorators';
import { CurrentUser } from '../../auth/auth.decorators';
import {
  ApproveSendInput,
  GmailSendingModel,
  ResolveSendInput,
  SendAttemptModel,
} from './gmail-send.model';
import { GmailSendService } from './gmail-send.service';
import { OutreachThreadService } from './outreach-thread.service';
import {
  ImproveOutreachInput,
  ImprovedRevisionModel,
  OutreachFollowUpModel,
  OutreachMessageModel,
  OutreachThreadModel,
  SaveOutreachRevisionInput,
  SetOutreachFollowUpInput,
  SetOutreachStatusInput,
  StartOutreachInput,
  StartOutreachResultModel,
} from './outreach.model';

/**
 * Saved messages and follow-ups (People Phase 2.2 and 2.3). Each operation checks on the server
 * that People and Outreach are on for you, except deleting a thread. Nothing is sent unless
 * Gmail sending is on and you approve that exact version.
 */
@Resolver()
export class OutreachResolver {
  constructor(
    private readonly threads: OutreachThreadService,
    private readonly gmailSend: GmailSendService,
  ) {}

  @Query(() => GmailSendingModel, {
    description: 'Can you send with Gmail now (all switches on), and how many mails are left today',
  })
  gmailSending(@CurrentUser() user: SessionUser): Promise<GmailSendingModel> {
    return this.gmailSend.sending(user.id);
  }

  @Query(() => [SendAttemptModel], { description: 'Gmail sends in one thread, newest first' })
  outreachSendAttempts(
    @CurrentUser() user: SessionUser,
    @Args('threadId', { type: () => Int }) threadId: number,
  ): Promise<SendAttemptModel[]> {
    return this.gmailSend.attempts(user.id, threadId);
  }

  @Mutation(() => SendAttemptModel, {
    description: 'Send this exact version with Gmail: you checked it. Never sends it twice.',
  })
  approveOutreachSend(
    @CurrentUser() user: SessionUser,
    @Args('input') input: ApproveSendInput,
  ): Promise<SendAttemptModel> {
    return this.gmailSend.approve(user.id, input);
  }

  @Mutation(() => SendAttemptModel, {
    description: 'A send with an unknown result: WAS_SENT, or SEND_AGAIN (your choice)',
  })
  resolveOutreachSend(
    @CurrentUser() user: SessionUser,
    @Args('input') input: ResolveSendInput,
  ): Promise<SendAttemptModel> {
    return this.gmailSend.resolve(user.id, input.attemptId, input.action);
  }

  @Query(() => OutreachThreadModel, { description: 'One of your message threads' })
  outreachThread(
    @CurrentUser() user: SessionUser,
    @Args('id', { type: () => Int }) id: number,
  ): Promise<OutreachThreadModel> {
    return this.threads.thread(user.id, id);
  }

  @Query(() => [OutreachMessageModel], { description: 'Saved versions of one step, newest first' })
  outreachRevisions(
    @CurrentUser() user: SessionUser,
    @Args('threadId', { type: () => Int }) threadId: number,
    @Args('step', { type: () => Int }) step: number,
  ): Promise<OutreachMessageModel[]> {
    return this.threads.revisions(user.id, threadId, step);
  }

  @Query(() => [OutreachFollowUpModel], {
    description: 'Follow-up reminders due before this date (default a week ahead)',
  })
  outreachFollowUps(
    @CurrentUser() user: SessionUser,
    @Args('dueBefore', { type: () => Date, nullable: true }) dueBefore?: Date | null,
  ): Promise<OutreachFollowUpModel[]> {
    return this.threads.followUps(user.id, dueBefore);
  }

  @Mutation(() => StartOutreachResultModel, {
    description: 'Starts a message to a person about a job, or opens the one already there',
  })
  startOutreach(
    @CurrentUser() user: SessionUser,
    @Args('input') input: StartOutreachInput,
  ): Promise<StartOutreachResultModel> {
    return this.threads.start(user.id, input);
  }

  @Mutation(() => OutreachMessageModel, { description: 'Saves your text as a new version' })
  saveOutreachRevision(
    @CurrentUser() user: SessionUser,
    @Args('input') input: SaveOutreachRevisionInput,
  ): Promise<OutreachMessageModel> {
    return this.threads.saveRevision(user.id, input);
  }

  @Mutation(() => OutreachMessageModel, { description: 'A fresh template version of a step' })
  regenerateOutreachDraft(
    @CurrentUser() user: SessionUser,
    @Args('threadId', { type: () => Int }) threadId: number,
    @Args('step', { type: () => Int }) step: number,
  ): Promise<OutreachMessageModel> {
    return this.threads.regenerate(user.id, threadId, step);
  }

  @Mutation(() => ImprovedRevisionModel, {
    description: 'Improves a saved step with your own AI key; unsupported sentences are dropped',
  })
  improveOutreachRevision(
    @CurrentUser() user: SessionUser,
    @Args('input') input: ImproveOutreachInput,
  ): Promise<ImprovedRevisionModel> {
    return this.threads.improve(user.id, input);
  }

  @Mutation(() => OutreachMessageModel, { description: 'The draft of the next follow-up' })
  startFollowUpDraft(
    @CurrentUser() user: SessionUser,
    @Args('threadId', { type: () => Int }) threadId: number,
  ): Promise<OutreachMessageModel> {
    return this.threads.startFollowUp(user.id, threadId);
  }

  @Mutation(() => OutreachThreadModel, {
    description: 'Ready, I sent it, Replied, No response, Cancelled... Nothing is sent.',
  })
  setOutreachStatus(
    @CurrentUser() user: SessionUser,
    @Args('input') input: SetOutreachStatusInput,
  ): Promise<OutreachThreadModel> {
    return this.threads.setStatus(user.id, input);
  }

  @Mutation(() => OutreachThreadModel, { description: 'Sets or clears the reminder date' })
  setOutreachFollowUp(
    @CurrentUser() user: SessionUser,
    @Args('input') input: SetOutreachFollowUpInput,
  ): Promise<OutreachThreadModel> {
    return this.threads.setFollowUp(user.id, input);
  }

  @Mutation(() => OutreachThreadModel, { description: 'Undoes your last change of this thread' })
  undoOutreachStatus(
    @CurrentUser() user: SessionUser,
    @Args('threadId', { type: () => Int }) threadId: number,
  ): Promise<OutreachThreadModel> {
    return this.threads.undo(user.id, threadId);
  }

  @Mutation(() => Boolean, {
    description: 'Deletes a thread with its versions and history; works even when it is off',
  })
  deleteOutreachThread(
    @CurrentUser() user: SessionUser,
    @Args('threadId', { type: () => Int }) threadId: number,
  ): Promise<boolean> {
    return this.threads.delete(user.id, threadId);
  }
}
