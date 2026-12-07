import { Controller, Get, Logger, Query, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Response } from 'express';
import type { SessionUser } from '../auth/auth.decorators';
import { CurrentUser, Public } from '../auth/auth.decorators';
import { CalendarService } from '../calendar/calendar.service';
import { PeopleService } from '../people/people.service';
import { CALENDAR_SCOPES, GmailClient, SEND_SCOPES } from './gmail.client';
import { GmailService } from './gmail.service';
import { makeState, readState } from './oauth-state';
import { tokenSecret } from './token-crypto';

/** Marks a sign-in that connects Google Calendar, so both share the one Google callback. */
const CALENDAR = 'cal.';
/** Marks "Allow sending" (gmail.send only, G1), asked separately from reading. */
const SEND = 'send.';

/**
 * The two browser steps of "Connect Gmail": /gmail/connect sends you to Google, Google sends you
 * back to /gmail/callback, and from there you land on Settings > Gmail with the result in the address.
 */
@Controller('gmail')
export class GmailController {
  private readonly logger = new Logger(GmailController.name);

  constructor(
    private readonly gmail: GmailService,
    private readonly calendar: CalendarService,
    private readonly client: GmailClient,
    private readonly config: ConfigService,
    private readonly people: PeopleService,
  ) {}

  private get secret(): string {
    return tokenSecret(this.config);
  }

  private back(result: string, what: 'gmail' | 'calendar' | 'gmailSend' = 'gmail'): string {
    const web = this.config.get<string>('WEB_URL') || 'http://localhost:3001';
    return `${web}/settings?${what}=${result}`;
  }

  @Get('connect')
  connect(@CurrentUser() user: SessionUser, @Res() res: Response): void {
    res.redirect(
      this.client.configured
        ? this.client.authUrl(makeState(user.id, this.secret))
        : this.back('not-configured'),
    );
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
   * Public so a missing login lands on Settings with an error, not a bare 401. Google sends your
   * browser here, so your login cookie comes along: it must belong to the same person as the
   * signed state. Otherwise someone could send you their own connect link and, once you said yes
   * at Google, get your mail on their account.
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
    res.redirect(await this.finish(user?.id, code, state, error));
  }

  /** Where to send the browser afterwards: Settings > Gmail, with the result in the address. */
  private async finish(
    loggedIn: number | undefined,
    code: string | undefined,
    state: string | undefined,
    error: string | undefined,
  ): Promise<string> {
    const what = kindOf(state);
    const prefix = { calendar: CALENDAR, gmailSend: SEND, gmail: '' }[what];
    const signed = state?.slice(prefix.length);
    const userId = signed ? readState(signed, this.secret) : null;
    if (userId === null || userId !== loggedIn) return this.back('error', what);
    if (error || !code) return this.back('denied', what);
    try {
      const { email, refreshToken } = await this.client.exchangeCode(code);
      if (what === 'calendar') await this.calendar.connect(userId, email, refreshToken);
      else if (what === 'gmail') await this.gmail.connect(userId, email, refreshToken);
      else if (!(await this.gmail.allowSending(userId, email, refreshToken))) {
        // Sending only for an address you connected for reading first.
        return this.back('not-connected', what);
      }
      return this.back('connected', what);
    } catch (failure) {
      this.logger.warn(`Connecting ${what} failed: ${String(failure)}`);
      return this.back('error', what);
    }
  }
}

/** Which sign-in came back: reading Gmail, Google Calendar, or Gmail sending. */
function kindOf(state: string | undefined): 'gmail' | 'calendar' | 'gmailSend' {
  if (state?.startsWith(CALENDAR)) return 'calendar';
  if (state?.startsWith(SEND)) return 'gmailSend';
  return 'gmail';
}
