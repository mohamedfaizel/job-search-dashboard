import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const USERINFO_URL = 'https://openidconnect.googleapis.com/v1/userinfo';
const GMAIL_URL = 'https://gmail.googleapis.com/gmail/v1/users/me';
export const READ_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';
export const COMPOSE_SCOPE = 'https://www.googleapis.com/auth/gmail.compose';
export const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.events';
/**
 * Sending (G1): asked only when you click "Allow sending". It asks for gmail.compose, which can
 * send: gmail.send is no longer asked for, so Google's consent screen lists 3 permissions, not 4.
 */
export const SEND_SCOPES = ['openid', 'email', COMPOSE_SCOPE];
/** Sign in with Google: only your name and email, nothing from Gmail. */
export const LOGIN_SCOPES = ['openid', 'email', 'profile'];
/**
 * "Connect Google": the 3 permissions in one Google screen. You can untick any of them there;
 * the app saves only what you allowed and shows "Allow" for the rest.
 */
export const ALL_SCOPES = ['openid', 'email', READ_SCOPE, COMPOSE_SCOPE, CALENDAR_SCOPE];
/** Read-only: the app can never send, change or delete mail. */
const SCOPES = ['openid', 'email', READ_SCOPE];
/**
 * Follow-up drafts: asked separately, only when you click "Allow drafts". The app only ever
 * creates drafts with it (you press Send in Gmail yourself); it never reads or sends with it.
 */
export const DRAFT_SCOPES = ['openid', 'email', COMPOSE_SCOPE];
/** Google Calendar: add, move and remove the interview events the app made. Nothing else. */
export const CALENDAR_SCOPES = ['openid', 'email', CALENDAR_SCOPE];

export interface MailMessage {
  id: string;
  from: string;
  subject: string;
  snippet: string;
  receivedAt: Date;
}

/** A job alert email with its plain text, for the alert reader (alert-mail.ts). */
export interface AlertMailMessage {
  id: string;
  from: string;
  subject: string;
  text: string;
  receivedAt: Date;
}

interface MessagePart {
  mimeType?: string;
  body?: { data?: string };
  parts?: MessagePart[];
}

/** Gmail sends bodies in base64url. */
const decode = (data: string) => Buffer.from(data, 'base64url').toString('utf8');

/** The first part of this MIME type, looking inside multipart parts too. */
function findPart(part: MessagePart | undefined, mimeType: string): string | null {
  if (!part) return null;
  if (part.mimeType === mimeType && part.body?.data) return decode(part.body.data);
  for (const child of part.parts ?? []) {
    const found = findPart(child, mimeType);
    if (found !== null) return found;
  }
  return null;
}

const BLOCK_TAGS = new Set(['br', 'p', 'div', 'tr', 'li', 'h1', 'h2', 'h3', 'h4', 'table']);
const ENTITIES: Record<string, string> = {
  '&nbsp;': ' ',
  '&amp;': '&',
  '&quot;': '"',
  '&#39;': "'",
  '&lt;': '<',
  '&gt;': '>',
};

/** The href of an opening <a> tag's inside ("a class=x href=\"…\""), or null. */
function hrefOf(tag: string): string | null {
  const at = tag.indexOf('href="');
  if (at < 0) return null;
  const end = tag.indexOf('"', at + 6);
  return end < 0 ? null : tag.slice(at + 6, end);
}

/**
 * An HTML-only email as plain text: one line per block, each link's URL on its own line after
 * its text, so the alert reader sees it like a plain text email. A plain loop, no regex
 * backtracking on long emails.
 */
export function htmlToText(html: string): string {
  let out = '';
  let link: string | null = null;
  let i = 0;
  while (i < html.length) {
    const open = html.indexOf('<', i);
    if (open < 0) {
      out += html.slice(i);
      break;
    }
    out += html.slice(i, open);
    const close = html.indexOf('>', open);
    if (close < 0) break;
    const tag = html.slice(open + 1, close).trim();
    const closing = tag.startsWith('/');
    const name = tag.replace(/^\//, '').split(/[\s/]/)[0]?.toLowerCase() ?? '';
    i = close + 1;
    if (!closing && (name === 'script' || name === 'style')) {
      const end = html.toLowerCase().indexOf(`</${name}`, i);
      i = end < 0 ? html.length : end;
    } else if (name === 'a' && !closing) {
      link = hrefOf(tag);
    } else if (name === 'a') {
      if (link) out += `\n${link}\n`;
      link = null;
    } else if (BLOCK_TAGS.has(name)) {
      out += '\n';
    }
  }
  return out
    .replace(/&(?:nbsp|amp|quot|#39|lt|gt);/g, (entity) => ENTITIES[entity] ?? entity)
    .split('\n')
    .map((line) => line.trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** The email's text: its text/plain part, or its HTML part turned into text. */
export function mailText(payload: MessagePart | undefined): string {
  const plain = findPart(payload, 'text/plain');
  if (plain !== null && plain.trim() !== '') return plain;
  const html = findPart(payload, 'text/html');
  return html === null ? '' : htmlToText(html);
}

/** Google said the refresh token no longer works (access revoked, or the account is gone). */
export class AccessRevokedError extends Error {}

/**
 * Gmail did not take a mail. `refused` is true when Gmail answered with a 4xx: then nothing was
 * sent for sure. Otherwise (a 5xx, a timeout, a lost connection) it may have been sent (G2).
 */
export class SendError extends Error {
  constructor(
    message: string,
    readonly refused: boolean,
  ) {
    super(message);
  }
}

interface TokenReply {
  access_token?: string;
  refresh_token?: string;
  /** The permissions you allowed, space separated. */
  scope?: string;
  error?: string;
}

/** Who signed in at Google, and what they allowed. */
export interface GoogleGrant {
  email: string;
  refreshToken: string | null;
  scopes: string[];
  /** Google's own id for the account. */
  sub: string;
  name: string;
  /** Google checked this email belongs to the person. */
  emailVerified: boolean;
}

interface ListReply {
  messages?: { id: string }[];
}

interface MessageReply {
  id: string;
  snippet?: string;
  internalDate?: string;
  payload?: MessagePart & { headers?: { name: string; value: string }[] };
}

const headerOf = (reply: MessageReply, name: string) =>
  reply.payload?.headers?.find((h) => h.name.toLowerCase() === name)?.value ?? '';

/** The few Google calls we need, with plain `fetch` (no Google library to learn or update). */
@Injectable()
export class GmailClient {
  constructor(private readonly config: ConfigService) {}

  get clientId(): string {
    return this.config.get<string>('GOOGLE_CLIENT_ID') ?? '';
  }

  /** Off until GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are set in .env. */
  get configured(): boolean {
    return this.clientId !== '' && (this.config.get<string>('GOOGLE_CLIENT_SECRET') ?? '') !== '';
  }

  get redirectUri(): string {
    return this.config.get<string>('GMAIL_REDIRECT_URI') || 'http://localhost:3000/gmail/callback';
  }

  authUrl(state: string, scopes = SCOPES): string {
    const login = scopes === LOGIN_SCOPES;
    const query = new URLSearchParams({
      client_id: this.clientId,
      redirect_uri: this.redirectUri,
      response_type: 'code',
      scope: scopes.join(' '),
      state,
      // Sign in needs no refresh token: only who you are, once.
      ...(login
        ? { prompt: 'select_account' }
        : {
            // offline + consent: Google must hand out a refresh token so we can check mail later.
            access_type: 'offline',
            prompt: 'consent select_account',
            // Keeps what you allowed before when you allow one more thing.
            include_granted_scopes: 'true',
          }),
    });
    return `${AUTH_URL}?${query.toString()}`;
  }

  /** Trades the one-time code from the sign-in for tokens, and reads which account signed in. */
  async exchangeCode(code: string): Promise<GoogleGrant> {
    const tokens = await this.token({ grant_type: 'authorization_code', code });
    if (!tokens.access_token) throw new Error('Google sent no access token');
    const reply = await fetch(USERINFO_URL, {
      headers: { authorization: `Bearer ${tokens.access_token}` },
    });
    const info = (await reply.json()) as {
      email?: string;
      sub?: string;
      name?: string;
      email_verified?: boolean;
    };
    if (!reply.ok || !info.email) throw new Error('Google did not say which account signed in');
    return {
      email: info.email,
      refreshToken: tokens.refresh_token ?? null,
      scopes: (tokens.scope ?? '').split(' ').filter(Boolean),
      sub: info.sub ?? '',
      name: info.name ?? '',
      emailVerified: info.email_verified === true,
    };
  }

  async accessToken(refreshToken: string): Promise<string> {
    const tokens = await this.token({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    });
    if (!tokens.access_token) throw new Error('Google sent no access token');
    return tokens.access_token;
  }

  /** Mail that came in over the last `days` days, not sent by you, newest first. */
  async recentMail(accessToken: string, days: number, max: number): Promise<MailMessage[]> {
    const query = `newer_than:${days}d -in:sent -in:drafts -in:spam -category:promotions -category:social`;
    const list = await this.get<ListReply>(
      accessToken,
      `/messages?${new URLSearchParams({ q: query, maxResults: String(max) }).toString()}`,
    );
    const ids = (list.messages ?? []).map((message) => message.id);
    const found: MailMessage[] = [];
    // A few at a time: polite to Google, and fast enough for a few dozen mails.
    for (let i = 0; i < ids.length; i += 5) {
      const batch = await Promise.all(
        ids.slice(i, i + 5).map((id) => this.message(accessToken, id)),
      );
      found.push(...batch);
    }
    return found;
  }

  /**
   * Job alert emails from these senders (addresses or domains) since `after`, newest first,
   * with their text. Alert emails often sit in Promotions or Updates, so those are read too.
   */
  async alertMail(
    accessToken: string,
    senders: string[],
    after: Date,
    max: number,
  ): Promise<AlertMailMessage[]> {
    const query = `from:(${senders.join(' OR ')}) after:${Math.floor(after.getTime() / 1000)} -in:sent -in:drafts -in:spam`;
    const list = await this.get<ListReply>(
      accessToken,
      `/messages?${new URLSearchParams({ q: query, maxResults: String(max) }).toString()}`,
    );
    const ids = (list.messages ?? []).map((message) => message.id);
    const found: AlertMailMessage[] = [];
    for (let i = 0; i < ids.length; i += 5) {
      const batch = await Promise.all(
        ids.slice(i, i + 5).map(async (id) => {
          const reply = await this.get<MessageReply>(
            accessToken,
            `/messages/${encodeURIComponent(id)}?format=full`,
          );
          return {
            id: reply.id,
            from: headerOf(reply, 'from'),
            subject: headerOf(reply, 'subject'),
            text: mailText(reply.payload),
            receivedAt: new Date(Number(reply.internalDate ?? Date.now())),
          };
        }),
      );
      found.push(...batch);
    }
    return found;
  }

  /** Sends one mail (`raw` is the whole RFC 2822 message). Returns Gmail's id for it. */
  async sendMail(accessToken: string, raw: string): Promise<string> {
    let reply: Response;
    try {
      reply = await fetch(`${GMAIL_URL}/messages/send`, {
        method: 'POST',
        headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
        body: JSON.stringify({ raw: Buffer.from(raw, 'utf8').toString('base64url') }),
        signal: AbortSignal.timeout(30_000),
      });
    } catch (error) {
      throw new SendError(`Gmail could not be reached: ${String(error)}`, false);
    }
    if (!reply.ok) {
      const refused = reply.status >= 400 && reply.status < 500;
      throw new SendError(`Gmail answered ${reply.status}`, refused);
    }
    const body = (await reply.json()) as { id?: string };
    return body.id ?? '';
  }

  /** Saves one mail in Drafts (`raw` is the whole RFC 2822 message). Returns the draft's id. */
  async createDraft(accessToken: string, raw: string): Promise<string> {
    const reply = await fetch(`${GMAIL_URL}/drafts`, {
      method: 'POST',
      headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ message: { raw: Buffer.from(raw, 'utf8').toString('base64url') } }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!reply.ok) throw new Error(`Gmail answered ${reply.status}`);
    const body = (await reply.json()) as { id?: string };
    return body.id ?? '';
  }

  /** Gmail's id of the mail in Sent with this Message-ID header, or null (needs reading access). */
  async findSent(accessToken: string, mailId: string): Promise<string | null> {
    const query = `in:sent rfc822msgid:${mailId}`;
    const list = await this.get<ListReply>(
      accessToken,
      `/messages?${new URLSearchParams({ q: query, maxResults: '1' }).toString()}`,
    );
    return list.messages?.[0]?.id ?? null;
  }

  /** Tells Google to forget the access. Best effort: the account is removed here either way. */
  async revoke(refreshToken: string): Promise<void> {
    await fetch('https://oauth2.googleapis.com/revoke', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token: refreshToken }),
      signal: AbortSignal.timeout(10_000),
    });
  }

  private async message(accessToken: string, id: string): Promise<MailMessage> {
    const path = `/messages/${encodeURIComponent(id)}?format=metadata&metadataHeaders=From&metadataHeaders=Subject`;
    const reply = await this.get<MessageReply>(accessToken, path);
    return {
      id: reply.id,
      from: headerOf(reply, 'from'),
      subject: headerOf(reply, 'subject'),
      snippet: reply.snippet ?? '',
      receivedAt: new Date(Number(reply.internalDate ?? Date.now())),
    };
  }

  private async get<T>(accessToken: string, path: string): Promise<T> {
    const reply = await fetch(`${GMAIL_URL}${path}`, {
      headers: { authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(20_000),
    });
    if (!reply.ok) throw new Error(`Gmail answered ${reply.status}`);
    return (await reply.json()) as T;
  }

  private async token(fields: Record<string, string>): Promise<TokenReply> {
    const reply = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: this.clientId,
        client_secret: this.config.get<string>('GOOGLE_CLIENT_SECRET') ?? '',
        redirect_uri: this.redirectUri,
        ...fields,
      }),
      signal: AbortSignal.timeout(20_000),
    });
    const body = (await reply.json()) as TokenReply;
    if (body.error === 'invalid_grant') throw new AccessRevokedError('Access was revoked');
    if (!reply.ok) throw new Error(`Google answered ${reply.status}`);
    return body;
  }
}
