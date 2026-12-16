import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CalendarService } from '../calendar/calendar.service';
import { PeopleService } from '../people/people.service';
import type { GoogleGrant } from './gmail.client';
import {
  ALL_SCOPES,
  CALENDAR_SCOPE,
  CALENDAR_SCOPES,
  COMPOSE_SCOPE,
  DRAFT_SCOPES,
  GmailClient,
  READ_SCOPE,
} from './gmail.client';
import { GmailService } from './gmail.service';
import { makeState, readState } from './oauth-state';
import { tokenSecret } from './token-crypto';

/** Marks a sign-in that connects Google Calendar, so both share the one Google callback. */
export const CALENDAR = 'cal.';
/** Marks "Allow sending" (gmail.send only, G1), asked separately from reading. */
export const SEND = 'send.';
/** Marks "Allow drafts" (gmail.compose only), for follow-up drafts. */
export const DRAFTS = 'draft.';
/** Marks a sign-in started in the phone app: the callback hands the code back to the app. */
export const APP = 'app.';
/**
 * The phone app's own link. The callback only ever sends a phone sign-in here, never to an
 * address taken from the request, so nobody can redirect the code to their own site.
 */
export const APP_LINK = 'jobsearchhunter://google';

export type GoogleConnectKind = 'gmail' | 'calendar' | 'gmailSend' | 'gmailDrafts';
/** How a sign-in ended, as Settings shows it. */
export type GoogleConnectResult = 'connected' | 'denied' | 'error' | 'not-connected';

/** Which sign-in came back: reading Gmail, Google Calendar, or Gmail sending. */
export function kindOf(state: string | undefined): GoogleConnectKind {
  const rest = state?.startsWith(APP) ? state.slice(APP.length) : state;
  if (rest?.startsWith(CALENDAR)) return 'calendar';
  if (rest?.startsWith(SEND)) return 'gmailSend';
  if (rest?.startsWith(DRAFTS)) return 'gmailDrafts';
  return 'gmail';
}

/**
 * Connecting Gmail or Google Calendar, shared by the browser callback (website) and the phone
 * app. The phone's browser has no login cookie, so for the phone the callback does not finish
 * the sign-in: it sends the code back to the app, and the app (logged in) finishes it.
 */
@Injectable()
export class GoogleConnectService {
  private readonly logger = new Logger(GoogleConnectService.name);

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

  /**
   * Google's sign-in page for the phone app, or null when Google sign-in isn't set up. `drafts`
   * asks for follow-up drafts (gmail.compose) on an address you already connected.
   */
  appUrl(userId: number, calendar: boolean, drafts = false): string | null {
    if (!this.client.configured) return null;
    if (drafts)
      return this.client.authUrl(APP + DRAFTS + makeState(userId, this.secret), DRAFT_SCOPES);
    const state = APP + (calendar ? CALENDAR : '') + makeState(userId, this.secret);
    return this.client.authUrl(state, calendar ? CALENDAR_SCOPES : ALL_SCOPES);
  }

  /** True when the sign-in came from the phone app. */
  fromApp(state: string | undefined): boolean {
    return !!state?.startsWith(APP);
  }

  /** Where the callback sends a phone sign-in: back into the app, with Google's answer. */
  appLink(code: string | undefined, state: string, error: string | undefined): string {
    const query = new URLSearchParams({ state });
    if (code) query.set('code', code);
    if (error) query.set('error', error);
    return `${APP_LINK}?${query.toString()}`;
  }

  /**
   * "Connect Google": one Google screen with the 3 permissions. One key serves them all; the
   * app saves only what you left ticked on Google's screen, and shows "Allow" for the rest.
   * Sending uses the drafts permission (gmail.compose can send), and only while the admin
   * switch for Gmail sending is on.
   */
  private async connectAll(userId: number, grant: GoogleGrant): Promise<void> {
    const { email, refreshToken, scopes } = grant;
    const compose = scopes.includes(COMPOSE_SCOPE);
    if (scopes.includes(READ_SCOPE) || compose)
      await this.gmail.connect(userId, email, refreshToken);
    if (compose) {
      await this.gmail.allowDrafts(userId, email, refreshToken);
      if (await this.people.gmailSendEnabledFor(userId)) {
        await this.gmail.allowSending(userId, email, refreshToken);
      }
    }
    if (scopes.includes(CALENDAR_SCOPE)) await this.calendar.connect(userId, email, refreshToken);
  }

  /**
   * Checks the signed state against the logged-in user, trades the code and saves the account.
   * The state must belong to the logged-in user: otherwise someone could send you their own
   * connect link and, once you said yes at Google, get your mail on their account.
   */
  async finish(
    loggedIn: number | undefined,
    code: string | undefined,
    state: string | undefined,
    error: string | undefined,
  ): Promise<{ what: GoogleConnectKind; result: GoogleConnectResult }> {
    const what = kindOf(state);
    const prefix =
      (this.fromApp(state) ? APP : '') +
      { calendar: CALENDAR, gmailSend: SEND, gmailDrafts: DRAFTS, gmail: '' }[what];
    const signed = state?.slice(prefix.length);
    const userId = signed ? readState(signed, this.secret) : null;
    if (userId === null || userId !== loggedIn) return { what, result: 'error' };
    if (error || !code) return { what, result: 'denied' };
    try {
      const grant = await this.client.exchangeCode(code);
      const { email, refreshToken } = grant;
      if (what === 'calendar') await this.calendar.connect(userId, email, refreshToken);
      else if (what === 'gmail') await this.connectAll(userId, grant);
      else if (what === 'gmailDrafts') {
        // Drafts only for an address you connected for reading first.
        if (!(await this.gmail.allowDrafts(userId, email, refreshToken))) {
          return { what, result: 'not-connected' };
        }
      } else if (!(await this.gmail.allowSending(userId, email, refreshToken))) {
        // Sending only for an address you connected for reading first.
        return { what, result: 'not-connected' };
      }
      return { what, result: 'connected' };
    } catch (failure) {
      this.logger.warn(`Connecting ${what} failed: ${String(failure)}`);
      return { what, result: 'error' };
    }
  }
}
