import { Controller, Get, Query, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Response } from 'express';
import type { SessionUser } from '../auth/auth.decorators';
import { CurrentUser, Public } from '../auth/auth.decorators';
import { StepsSession } from '../auth/steps/steps-session';
import { AuthNext } from '../auth/steps/steps.model';
import { LOGIN, LoginStepsService } from '../auth/steps/steps.service';
import { PeopleService } from '../people/people.service';
import {
  ALL_SCOPES,
  CALENDAR_SCOPES,
  DRAFT_SCOPES,
  GmailClient,
  SEND_SCOPES,
} from './gmail.client';
import type { GoogleConnectKind } from './google-connect.service';
import { CALENDAR, DRAFTS, GoogleConnectService, SEND } from './google-connect.service';
import { makeState } from './oauth-state';
import { tokenSecret } from './token-crypto';

/**
 * The two browser steps of "Connect Gmail": /gmail/connect sends you to Google, Google sends you
 * back to /gmail/callback, and from there you land on Settings > Gmail with the result in the
 * address. A sign-in started in the phone app goes back to the app instead.
 */
@Controller('gmail')
export class GmailController {
  constructor(
    private readonly connector: GoogleConnectService,
    private readonly client: GmailClient,
    private readonly config: ConfigService,
    private readonly people: PeopleService,
    private readonly login: LoginStepsService,
    private readonly session: StepsSession,
  ) {}

  private get secret(): string {
    return tokenSecret(this.config);
  }

  private back(result: string, what: GoogleConnectKind = 'gmail'): string {
    const web = this.config.get<string>('WEB_URL') || 'http://localhost:3001';
    return `${web}/settings?${what}=${result}`;
  }
  private get web(): string {
    return this.config.get<string>('WEB_URL') || 'http://localhost:3001';
  }

  /** "Connect Google": reading Gmail, drafts + send, and calendar events, in one Google screen. */
  @Get('connect')
  connect(@CurrentUser() user: SessionUser, @Res() res: Response): void {
    res.redirect(
      this.client.configured
        ? this.client.authUrl(makeState(user.id, this.secret), ALL_SCOPES)
        : this.back('not-configured'),
    );
  }

  /** Sign in with Google on the website (Log in and Sign up pages). */
  @Public()
  @Get('login')
  googleLogin(@Query('invite') invite: string | undefined, @Res() res: Response): void {
    const url = this.login.googleUrl(false, invite?.slice(0, 200));
    res.redirect(url ?? `${this.web}/login?google=GOOGLE_FAILED`);
  }

  /**
   * Google came back from Sign in with Google: log in (cookie) and open My Jobs, or open the
   * 2-step code screen, or the login page with the reason it failed.
   */
  private async finishLogin(code: string | undefined, state: string, res: Response): Promise<void> {
    try {
      const step = await this.session.finish(await this.login.googleFinish(code, state), { res });
      if (step.next === AuthNext.DONE) {
        res.redirect(`${this.web}/jobs`);
        return;
      }
      const query = new URLSearchParams({ step: step.next, ticket: step.ticket ?? '' });
      res.redirect(`${this.web}/login?${query.toString()}`);
    } catch (failure) {
      const code =
        (failure as { getResponse?: () => { code?: string } }).getResponse?.().code ??
        'GOOGLE_FAILED';
      res.redirect(`${this.web}/login?google=${encodeURIComponent(code)}`);
    }
  }

  /** Same as Connect Gmail, but asks Google for calendar events instead of mail. */
  @Get('calendar/connect')
  connectCalendar(@CurrentUser() user: SessionUser, @Res() res: Response): void {
    res.redirect(
      this.client.configured
        ? this.client.authUrl(CALENDAR + makeState(user.id, this.secret), CALENDAR_SCOPES)
        : this.back('not-configured', 'calendar'),
    );
  }

  /**
   * "Allow sending": asks Google for gmail.send only. Reading is never widened, and sending is
   * never part of Connect Gmail. Pick the address you already connected.
   */
  @Get('send/connect')
  async connectSending(@CurrentUser() user: SessionUser, @Res() res: Response): Promise<void> {
    if (!this.client.configured) {
      res.redirect(this.back('not-configured', 'gmailSend'));
      return;
    }
    // The admin switch (starts Off) and Outreach must be on before Google is even asked.
    if (!(await this.people.gmailSendEnabledFor(user.id))) {
      res.redirect(this.back('off', 'gmailSend'));
      return;
    }
    res.redirect(this.client.authUrl(SEND + makeState(user.id, this.secret), SEND_SCOPES));
  }

  /**
   * "Allow drafts": asks Google for gmail.compose only, so the app can put follow-up emails in
   * your Drafts. It never sends them: you press Send in Gmail. Pick the address you connected.
   */
  @Get('drafts/connect')
  connectDrafts(@CurrentUser() user: SessionUser, @Res() res: Response): void {
    res.redirect(
      this.client.configured
        ? this.client.authUrl(DRAFTS + makeState(user.id, this.secret), DRAFT_SCOPES)
        : this.back('not-configured', 'gmailDrafts'),
    );
  }

  /**
   * Public so a missing login lands on Settings with an error, not a bare 401. Google sends your
   * browser here, so your login cookie comes along: the service checks it is the same person as
   * the signed state. A phone sign-in has no cookie in the browser, so it goes back to the app,
   * which finishes it while logged in (finishGoogleConnect).
   */
  @Public()
  @Get('callback')
  async callback(
    @CurrentUser() user: SessionUser | undefined,
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Query('error') error: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    if (state && this.connector.fromApp(state)) {
      res.redirect(this.connector.appLink(code, state, error));
      return;
    }
    if (state?.startsWith(LOGIN)) {
      await this.finishLogin(error ? undefined : code, state, res);
      return;
    }
    const { what, result } = await this.connector.finish(user?.id, code, state, error);
    res.redirect(this.back(result, what));
  }
}
