import { Args, Int, Mutation, Query, Resolver } from '@nestjs/graphql';
import type { SessionUser } from '../auth/auth.decorators';
import { CurrentUser } from '../auth/auth.decorators';
import { GmailStatusModel, GmailSyncResultModel, MailSuggestionModel } from './gmail.model';
import { GmailService } from './gmail.service';
import { GoogleConnectService } from './google-connect.service';

/** Everything here is about the logged-in user's own accounts: the id comes from the session. */
@Resolver()
export class GmailResolver {
  constructor(
    private readonly gmail: GmailService,
    private readonly connector: GoogleConnectService,
  ) {}

  @Query(() => String, {
    nullable: true,
    description:
      'Phone app: Google sign-in page for Gmail (calendar false) or Google Calendar (true). ' +
      'Null when Google sign-in is not set up on this server.',
  })
  googleConnectUrl(
    @CurrentUser() user: SessionUser,
    @Args('calendar', { type: () => Boolean }) calendar: boolean,
    @Args('drafts', {
      type: () => Boolean,
      nullable: true,
      description: 'True asks for follow-up drafts (gmail.compose) instead',
    })
    drafts?: boolean | null,
  ): string | null {
    return this.connector.appUrl(user.id, calendar, drafts ?? false);
  }

  @Mutation(() => String, {
    description:
      'Phone app: finishes a Google sign-in the app got back. Says connected, denied, error ' +
      'or not-connected.',
  })
  async finishGoogleConnect(
    @CurrentUser() user: SessionUser,
    @Args('code') code: string,
    @Args('state') state: string,
  ): Promise<string> {
    if (!this.connector.fromApp(state)) return 'error';
    return (await this.connector.finish(user.id, code, state, undefined)).result;
  }

  @Query(() => GmailStatusModel, { description: 'Your connected Gmail accounts.' })
  gmailStatus(@CurrentUser() user: SessionUser): Promise<GmailStatusModel> {
    return this.gmail.status(user.id);
  }

  @Query(() => [MailSuggestionModel], {
    description: 'Tracker changes suggested by employer emails, waiting for your answer.',
  })
  mailSuggestions(@CurrentUser() user: SessionUser): Promise<MailSuggestionModel[]> {
    return this.gmail.suggestions(user.id);
  }

  @Mutation(() => GmailSyncResultModel, {
    description: 'Reads the last two weeks of mail in every connected account, now.',
  })
  syncGmail(@CurrentUser() user: SessionUser): Promise<GmailSyncResultModel> {
    return this.gmail.syncUser(user.id);
  }

  @Mutation(() => Boolean, {
    description: 'Settings > Gmail: let clear emails move jobs by themselves (true) or not',
  })
  setMailAutoStatus(@CurrentUser() user: SessionUser, @Args('on') on: boolean): Promise<boolean> {
    return this.gmail.setAutoStatus(user.id, on);
  }

  @Mutation(() => Boolean, {
    description: 'Undo in the bell: the jobs clear emails moved go back to where they were',
  })
  undoMailAuto(
    @CurrentUser() user: SessionUser,
    @Args('notificationId', { type: () => Int }) notificationId: number,
  ): Promise<boolean> {
    return this.gmail.undoAuto(user.id, notificationId);
  }

  @Mutation(() => Boolean, {
    description: 'Stops sending from this Gmail address at once; reading stays connected.',
  })
  stopGmailSending(
    @CurrentUser() user: SessionUser,
    @Args('id', { type: () => Int }) id: number,
  ): Promise<boolean> {
    return this.gmail.stopSending(user.id, id);
  }

  @Mutation(() => Boolean, {
    description: 'Stops follow-up drafts in this Gmail address at once; reading stays connected.',
  })
  stopGmailDrafts(
    @CurrentUser() user: SessionUser,
    @Args('id', { type: () => Int }) id: number,
  ): Promise<boolean> {
    return this.gmail.stopDrafts(user.id, id);
  }

  @Mutation(() => Boolean, { description: 'Removes a Gmail account and its pending suggestions.' })
  disconnectGmail(
    @CurrentUser() user: SessionUser,
    @Args('id', { type: () => Int }) id: number,
  ): Promise<boolean> {
    return this.gmail.disconnect(user.id, id);
  }

  @Mutation(() => Boolean, { description: 'Moves the job to the status the email points to.' })
  approveMailSuggestion(
    @CurrentUser() user: SessionUser,
    @Args('id', { type: () => Int }) id: number,
  ): Promise<boolean> {
    return this.gmail.approve(user.id, id);
  }

  @Mutation(() => Boolean, { description: 'Ignores a suggestion. It will not come back.' })
  dismissMailSuggestion(
    @CurrentUser() user: SessionUser,
    @Args('id', { type: () => Int }) id: number,
  ): Promise<boolean> {
    return this.gmail.dismiss(user.id, id);
  }
}
