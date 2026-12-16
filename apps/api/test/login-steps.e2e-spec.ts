import request from 'supertest';
import type { MockInstance } from 'vitest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { hashCode, totpAt } from '../src/auth/steps/codes';
import { CALENDAR_SCOPE, COMPOSE_SCOPE, GmailClient, READ_SCOPE } from '../src/gmail/gmail.client';
import { makeState } from '../src/gmail/oauth-state';
import { encryptToken, keyFrom } from '../src/gmail/token-crypto';
import type { GqlResult, TestApp } from './helpers';
import { createTestApp, grant, resetDatabase } from './helpers';

const KEY = 'test-gmail-key';
const SIGN_UP = `mutation ($input: SignUpInput!) { signUp(input: $input) { next ticket sentTo resendIn user { email } } }`;
const LOG_IN = `mutation ($input: LogInInput!) { logIn(input: $input) { next ticket user { email } } }`;
const CONFIRM = `mutation ($ticket: String!, $code: String!) { confirmEmailCode(ticket: $ticket, code: $code) { next ticket user { email } } }`;
const RESEND = `mutation ($ticket: String!) { resendEmailCode(ticket: $ticket) { next ticket } }`;
const TWO_STEP_CODE = `mutation ($ticket: String!, $code: String!) { confirmTwoStepCode(ticket: $ticket, code: $code) { next user { email } } }`;
const ME = `query { me { email } }`;

interface Step {
  next: string;
  ticket: string | null;
  sentTo?: string | null;
  resendIn?: number | null;
  user: { email: string } | null;
}

describe('login steps: email codes, 2-step login and Sign in with Google', () => {
  let t: TestApp;
  let client: GmailClient;
  let sendMail: MockInstance<GmailClient['sendMail']>;
  let exchange: MockInstance<GmailClient['exchangeCode']>;

  beforeAll(async () => {
    t = await createTestApp({
      GOOGLE_CLIENT_ID: 'client-id',
      GOOGLE_CLIENT_SECRET: 'client-secret',
      GMAIL_TOKEN_KEY: KEY,
      WEB_URL: 'https://app.test',
    });
    client = t.app.get(GmailClient);
    vi.spyOn(client, 'accessToken').mockResolvedValue('access');
    sendMail = vi.spyOn(client, 'sendMail').mockResolvedValue('gmail-1');
    exchange = vi.spyOn(client, 'exchangeCode');
  });
  afterAll(async () => {
    await t.app.close();
  });
  beforeEach(async () => {
    await resetDatabase(t.prisma);
    sendMail.mockClear();
    exchange.mockReset();
  });

  /** A browser-like client that keeps cookies between requests. */
  function browser() {
    const agent = request.agent(t.server);
    return async <T>(query: string, variables?: Record<string, unknown>) => {
      const res = await agent.post('/graphql').send({ query, variables });
      return {
        body: res.body as GqlResult<T>,
        cookies: JSON.stringify(res.headers['set-cookie'] ?? []),
      };
    };
  }

  /** The admin (first account) with a connected Gmail that may send the codes. */
  async function adminWithGmail() {
    const admin = await t.prisma.user.create({
      data: {
        email: 'admin@example.com',
        name: 'Admin',
        passwordHash: 'x',
        role: 'ADMIN',
        emailVerifiedAt: new Date(),
      },
    });
    await t.prisma.gmailAccount.create({
      data: {
        userId: admin.id,
        email: 'admin@gmail.com',
        refreshToken: encryptToken('read', keyFrom(KEY)),
        draftToken: encryptToken('compose', keyFrom(KEY)),
      },
    });
  }

  /** The code inside the last email the app sent. */
  function lastCode(): string {
    const raw = sendMail.mock.calls.at(-1)?.[1] ?? '';
    const body = raw.split('\r\n\r\n')[1] ?? '';
    return (
      /\d{6}/.exec(Buffer.from(body.replace(/\r\n/g, ''), 'base64').toString('utf8'))?.[0] ?? ''
    );
  }

  const ADA = { name: 'Ada', email: 'ada@example.com', password: 'a-long-password' };

  it('emails a code after sign-up and logs in only once it is typed', async () => {
    await adminWithGmail();
    const gql = browser();
    const signUp = await gql<{ signUp: Step }>(SIGN_UP, { input: ADA });
    const step = signUp.body.data!.signUp;
    expect(step).toMatchObject({
      next: 'EMAIL_CODE',
      sentTo: 'ad…@example.com',
      resendIn: 45,
      user: null,
    });
    // No session yet: a password alone does not log in.
    expect(signUp.cookies).not.toContain('session=');
    expect(sendMail).toHaveBeenCalledTimes(1);
    expect(sendMail.mock.calls[0]?.[1]).toContain('To: ada@example.com');
    expect(sendMail.mock.calls[0]?.[1]).toContain('From: admin@gmail.com');
    const code = lastCode();
    expect(code).toMatch(/^\d{6}$/);

    const wrong = await gql(CONFIRM, {
      ticket: step.ticket,
      code: code === '000000' ? '111111' : '000000',
    });
    expect(wrong.body.errors?.[0]?.extensions?.['apiCode']).toBe('CODE_WRONG');
    const soon = await gql(RESEND, { ticket: step.ticket });
    expect(soon.body.errors?.[0]?.extensions?.['apiCode']).toBe('CODE_WAIT');

    const ok = await gql<{ confirmEmailCode: Step }>(CONFIRM, { ticket: step.ticket, code });
    expect(ok.body.data?.confirmEmailCode).toMatchObject({
      next: 'DONE',
      user: { email: 'ada@example.com' },
    });
    expect(ok.cookies).toContain('session=');
    expect((await gql<{ me: { email: string } }>(ME)).body.data?.me.email).toBe('ada@example.com');
    const user = await t.prisma.user.findUniqueOrThrow({ where: { email: 'ada@example.com' } });
    expect(user.emailVerifiedAt).not.toBeNull();
    expect(await t.prisma.loginCode.count()).toBe(0);
  });

  it('sends a new code after 45 seconds, and stops a code after 5 wrong tries', async () => {
    await adminWithGmail();
    const gql = browser();
    const step = (await gql<{ signUp: Step }>(SIGN_UP, { input: ADA })).body.data!.signUp;
    await t.prisma.loginCode.updateMany({ data: { sentAt: new Date(Date.now() - 60_000) } });
    const again = await gql<{ resendEmailCode: Step }>(RESEND, { ticket: step.ticket });
    expect(again.body.data?.resendEmailCode.next).toBe('EMAIL_CODE');
    expect(sendMail).toHaveBeenCalledTimes(2);

    await t.prisma.loginCode.updateMany({ data: { tries: 5 } });
    const late = await gql(CONFIRM, { ticket: step.ticket, code: lastCode() });
    expect(late.body.errors?.[0]?.extensions?.['apiCode']).toBe('CODE_EXPIRED');
    const forged = await gql(CONFIRM, { ticket: 'not-a-real-ticket', code: '123456' });
    expect(forged.body.errors?.[0]?.extensions?.['apiCode']).toBe('CODE_EXPIRED');
  });

  it('asks an unchecked account for a code at login, and skips it with no Gmail to send', async () => {
    // No admin Gmail: the first account (the admin) is let in without a code.
    const gql = browser();
    const first = await gql<{ signUp: Step }>(SIGN_UP, { input: ADA });
    expect(first.body.data?.signUp).toMatchObject({
      next: 'DONE',
      user: { email: 'ada@example.com' },
    });
    expect(first.cookies).toContain('session=');
    expect(sendMail).not.toHaveBeenCalled();

    await t.prisma.user.update({
      where: { email: 'ada@example.com' },
      data: { emailVerifiedAt: null },
    });
    await t.prisma.gmailAccount.create({
      data: {
        userId: 1,
        email: 'ada@gmail.com',
        refreshToken: encryptToken('read', keyFrom(KEY)),
        sendToken: encryptToken('send', keyFrom(KEY)),
      },
    });
    const login = await browser()<{ logIn: Step }>(LOG_IN, {
      input: { email: ADA.email, password: ADA.password },
    });
    expect(login.body.data?.logIn.next).toBe('EMAIL_CODE');
    expect(login.cookies).not.toContain('session=');
  });

  it('turns 2-step login on, asks for it at login, and takes a backup code once', async () => {
    const gql = browser();
    await gql(SIGN_UP, { input: ADA });
    const setup = await gql<{ startTwoStep: { secret: string; link: string; qrSvg: string } }>(
      'mutation { startTwoStep { secret link qrSvg } }',
    );
    const { secret, link, qrSvg } = setup.body.data!.startTwoStep;
    expect(link).toContain(`secret=${secret}`);
    expect(qrSvg).toContain('<svg');
    const wrong = await gql('mutation { confirmTwoStep(code: "000000") }');
    expect(wrong.body.errors?.[0]?.extensions?.['apiCode']).toBe('CODE_WRONG');
    const now = totpAt(secret, Math.floor(Date.now() / 30_000));
    const on = await gql<{ confirmTwoStep: string[] }>(
      `mutation { confirmTwoStep(code: "${now}") }`,
    );
    const backups = on.body.data!.confirmTwoStep;
    expect(backups).toHaveLength(10);
    const again = await gql('mutation { startTwoStep { secret } }');
    expect(again.body.errors?.[0]?.extensions?.['apiCode']).toBe('TWO_STEP_ON');
    const status = await gql<{ twoStepStatus: { on: boolean; backupLeft: number } }>(
      'query { twoStepStatus { on backupLeft since } }',
    );
    expect(status.body.data?.twoStepStatus).toMatchObject({ on: true, backupLeft: 10 });

    const other = browser();
    const login = await other<{ logIn: Step }>(LOG_IN, {
      input: { email: ADA.email, password: ADA.password },
    });
    expect(login.body.data?.logIn.next).toBe('TWO_STEP');
    const ticket = login.body.data!.logIn.ticket;
    // An email-code ticket can't be used for the 2-step screen, and the other way round.
    const crossed = await other(CONFIRM, { ticket, code: '123456' });
    expect(crossed.body.errors?.[0]?.extensions?.['apiCode']).toBe('CODE_EXPIRED');
    const bad = await other(TWO_STEP_CODE, { ticket, code: '000000' });
    expect(bad.body.errors?.[0]?.extensions?.['apiCode']).toBe('CODE_WRONG');
    const ok = await other<{ confirmTwoStepCode: Step }>(TWO_STEP_CODE, {
      ticket,
      code: backups[0],
    });
    expect(ok.body.data?.confirmTwoStepCode.next).toBe('DONE');
    expect(ok.cookies).toContain('session=');
    const user = await t.prisma.user.findUniqueOrThrow({ where: { email: 'ada@example.com' } });
    expect(user.totpBackup).toHaveLength(9);
    expect(user.totpBackup).not.toContain(hashCode(backups[0]!));

    const off = await gql<{ stopTwoStep: boolean }>(
      `mutation { stopTwoStep(code: "${totpAt(secret, Math.floor(Date.now() / 30_000))}") }`,
    );
    expect(off.body.data?.stopTwoStep).toBe(true);
    expect(
      (await gql<{ stopTwoStep: boolean }>('mutation { stopTwoStep(code: "000000") }')).body.data
        ?.stopTwoStep,
    ).toBe(true);
    const anon = await t.anonymous('query { twoStepStatus { on } }');
    expect(anon.errors?.[0]?.message).toBe('Please log in');
  });

  /** Starts Sign in with Google and returns the state Google would send back. */
  async function googleState(
    query: Record<string, string> = {},
  ): Promise<{ state: string; scope: string }> {
    const res = await request(t.server).get('/gmail/login').query(query).expect(302);
    const url = new URL(res.headers['location'] as string);
    return { state: url.searchParams.get('state')!, scope: url.searchParams.get('scope')! };
  }

  it('signs in with Google: makes the account, links an old one, and follows invite only', async () => {
    const { state, scope } = await googleState();
    expect(scope).toBe('openid email profile');
    exchange.mockResolvedValueOnce(grant({ email: 'New@Gmail.com', name: 'New Person' }));
    const done = await request(t.server)
      .get('/gmail/callback')
      .query({ code: 'c', state })
      .expect(302);
    expect(done.headers['location']).toBe('https://app.test/jobs');
    expect(String(done.headers['set-cookie'])).toContain('session=');
    const made = await t.prisma.user.findUniqueOrThrow({ where: { email: 'new@gmail.com' } });
    expect(made).toMatchObject({
      name: 'New Person',
      googleId: 'google-New@Gmail.com',
      role: 'ADMIN',
    });
    expect(made.emailVerifiedAt).not.toBeNull();

    // An account made with a password gets linked by its email.
    await t.prisma.user.create({
      data: { email: 'old@example.com', name: 'Old', passwordHash: 'x' },
    });
    exchange.mockResolvedValueOnce(grant({ email: 'old@example.com', sub: 'g-old' }));
    await request(t.server).get('/gmail/callback').query({ code: 'c', state }).expect(302);
    const old = await t.prisma.user.findUniqueOrThrow({ where: { email: 'old@example.com' } });
    expect(old.googleId).toBe('g-old');
    expect(old.emailVerifiedAt).not.toBeNull();

    // Invite only: a new Google account needs an invite.
    await t.prisma.appSetting.upsert({
      where: { id: 1 },
      create: { id: 1, signupMode: 'INVITE' },
      update: { signupMode: 'INVITE' },
    });
    exchange.mockResolvedValueOnce(grant({ email: 'stranger@gmail.com' }));
    const blocked = await request(t.server)
      .get('/gmail/callback')
      .query({ code: 'c', state })
      .expect(302);
    expect(blocked.headers['location']).toBe('https://app.test/login?google=INVITE_NEEDED');
    expect(await t.prisma.user.count({ where: { email: 'stranger@gmail.com' } })).toBe(0);
  });

  it('turns away unchecked Google emails, canceled and forged sign-ins, and switched-off accounts', async () => {
    const { state } = await googleState({ invite: 'abc' });
    exchange.mockResolvedValueOnce(grant({ email: 'x@gmail.com', emailVerified: false }));
    const unchecked = await request(t.server).get('/gmail/callback').query({ code: 'c', state });
    expect(unchecked.headers['location']).toContain('google=GOOGLE_UNVERIFIED');
    const canceled = await request(t.server)
      .get('/gmail/callback')
      .query({ error: 'access_denied', state });
    expect(canceled.headers['location']).toContain('google=GOOGLE_DENIED');
    const forged = await request(t.server)
      .get('/gmail/callback')
      .query({ code: 'c', state: `login.~${makeState(0, 'wrong-secret')}` });
    expect(forged.headers['location']).toContain('google=GOOGLE_FAILED');
    exchange.mockRejectedValueOnce(new Error('Google is down'));
    const failed = await request(t.server).get('/gmail/callback').query({ code: 'c', state });
    expect(failed.headers['location']).toContain('google=GOOGLE_FAILED');

    await t.prisma.user.create({
      data: { email: 'off@example.com', name: 'Off', passwordHash: 'x', disabledAt: new Date() },
    });
    exchange.mockResolvedValueOnce(grant({ email: 'off@example.com' }));
    const off = await request(t.server).get('/gmail/callback').query({ code: 'c', state });
    expect(off.headers['location']).toContain('google=ACCOUNT_DISABLED');
  });

  it('asks for the 2-step code after Google, and lets the phone app finish Google sign-in', async () => {
    await t.prisma.user.create({
      data: {
        email: 'two@example.com',
        name: 'Two',
        passwordHash: 'x',
        emailVerifiedAt: new Date(),
        totpSecret: encryptToken('JBSWY3DPEHPK3PXP', keyFrom(KEY)),
      },
    });
    const { state } = await googleState();
    exchange.mockResolvedValueOnce(grant({ email: 'two@example.com' }));
    const res = await request(t.server).get('/gmail/callback').query({ code: 'c', state });
    const next = new URL(res.headers['location'] as string);
    expect(next.pathname).toBe('/login');
    expect(next.searchParams.get('step')).toBe('TWO_STEP');
    expect(res.headers['set-cookie']).toBeUndefined();

    const link = await t.anonymous<{ googleLogInUrl: { url: string } }>(
      'query { googleLogInUrl(app: true, invite: "inv") { url } }',
    );
    const appState = new URL(link.data!.googleLogInUrl.url).searchParams.get('state')!;
    expect(appState.startsWith('app.login.')).toBe(true);
    const back = await request(t.server)
      .get('/gmail/callback')
      .query({ code: 'c2', state: appState });
    expect(back.headers['location']).toMatch(/^jobsearchhunter:\/\/google\?/);

    exchange.mockResolvedValueOnce(grant({ email: 'phone@gmail.com' }));
    const gql = browser();
    const phone = await gql<{ googleLogIn: Step }>(
      'mutation ($code: String!, $state: String!) { googleLogIn(code: $code, state: $state) { next user { email } } }',
      { code: 'c2', state: appState },
    );
    expect(phone.body.data?.googleLogIn).toMatchObject({
      next: 'DONE',
      user: { email: 'phone@gmail.com' },
    });
    expect(phone.cookies).toContain('session=');
  });

  it('connects Gmail, drafts and Calendar in one Google screen, saving only what was allowed', async () => {
    await t.prisma.user.create({
      data: { id: 1, email: 'admin@example.com', name: 'Admin', passwordHash: 'x', role: 'ADMIN' },
    });
    const res = await request(t.server)
      .get('/gmail/connect')
      .set('Cookie', t.cookieFor('ADMIN'))
      .expect(302);
    const url = new URL(res.headers['location'] as string);
    const scope = url.searchParams.get('scope')!;
    for (const one of [READ_SCOPE, COMPOSE_SCOPE, CALENDAR_SCOPE]) expect(scope).toContain(one);
    expect(scope).not.toContain('gmail.send');
    expect(url.searchParams.get('include_granted_scopes')).toBe('true');

    exchange.mockResolvedValueOnce(
      grant({ email: 'me@gmail.com', scopes: [READ_SCOPE, COMPOSE_SCOPE, CALENDAR_SCOPE] }),
    );
    await request(t.server)
      .get('/gmail/callback')
      .set('Cookie', t.cookieFor('ADMIN'))
      .query({ code: 'c', state: url.searchParams.get('state') })
      .expect(302);
    const account = await t.prisma.gmailAccount.findFirstOrThrow({ where: { userId: 1 } });
    expect(account.draftGrantedAt).not.toBeNull();
    expect(await t.prisma.googleCalendar.count({ where: { userId: 1 } })).toBe(1);

    // Only calendar ticked on Google's screen: no Gmail account is made.
    await t.prisma.gmailAccount.deleteMany();
    exchange.mockResolvedValueOnce(grant({ email: 'cal@gmail.com', scopes: [CALENDAR_SCOPE] }));
    await request(t.server)
      .get('/gmail/callback')
      .set('Cookie', t.cookieFor('ADMIN'))
      .query({ code: 'c', state: url.searchParams.get('state') })
      .expect(302);
    expect(await t.prisma.gmailAccount.count()).toBe(0);
  });
});
