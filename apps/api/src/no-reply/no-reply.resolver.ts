import { Args, Int, Mutation, Resolver } from '@nestjs/graphql';
import type { SessionUser } from '../auth/auth.decorators';
import { CurrentUser } from '../auth/auth.decorators';
import { NoReplyService } from './no-reply.service';

/** Only the logged-in user's own applications: the id comes from the session. */
@Resolver()
export class NoReplyResolver {
  constructor(private readonly noReply: NoReplyService) {}

  @Mutation(() => Boolean, {
    description: 'Settings: move Applied jobs with no news for 30 days to No reply (true) or not',
  })
  setAutoNoReply(@CurrentUser() user: SessionUser, @Args('on') on: boolean): Promise<boolean> {
    return this.noReply.setOn(user.id, on);
  }

  @Mutation(() => Boolean, {
    description: 'Undo in the bell: the jobs moved to No reply go back to Applied',
  })
  undoNoReply(
    @CurrentUser() user: SessionUser,
    @Args('notificationId', { type: () => Int }) notificationId: number,
  ): Promise<boolean> {
    return this.noReply.undo(user.id, notificationId);
  }
}
