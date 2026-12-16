import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AuthService } from '../src/auth/auth.service';
import type { GqlResult, TestApp } from './helpers';
import { createTestApp, resetDatabase } from './helpers';

const ME = `query { me { id email name role } }`;
const SIGN_UP = `mutation ($input: SignUpInput!) { signUp(input: $input) { user { id email name role } } }`;
const LOG_IN = `mutation ($input: LogInInput!) { logIn(input: $input) { user { email role } } }`;
const LOG_OUT = `mutation { logOut }`;
const SET_LOCALE = `mutation ($locale: String!) { setLocale(locale: $locale) { locale } }`;
const JOBS = `query { jobsPage { total } }`;
const SYNC = `mutation { syncJobs(input: { titles: ["frontend"] }) { fetched } }`;
const SAVED = `query { savedSearches { id } }`;

const MOHAMED = { name: 'Mohamed', email: 'Mohamed@Example.com ', password: 'correct horse' };
const VISITOR = { name: 'Visitor', email: 'visitor@example.com', password: 'visitor-pass' };

describe('auth', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.app.close();
  });
  beforeEach(async () => {
    await resetDatabase(t.prisma);
  });

  /** A browser-like client that keeps cookies between requests. */
  function browser() {
    const agent = request.agent(t.server);
    const gql = async <T>(query: string, variables?: Record<string, unknown>) => {
      const res = await agent.post('/graphql').send({ query, variables });
      return { body: res.body as GqlResult<T>, cookies: res.headers['set-cookie'] as unknown };
    };
    return gql;
  }

  it('turns away callers who are not logged in, except for public endpoints', async () => {
    const jobs = await t.anonymous(JOBS);
    expect(jobs.errors?.[0]?.message).toBe('Please log in');

    expect((await t.anonymous<{ me: null }>(ME)).data).toEqual({ me: null });
    const health = await request(t.server).get('/health');
    expect(health.status).toBe(200);
  });

  it('makes the first account the admin and keeps it logged in with an httpOnly cookie', async () => {
    const gql = browser();

    const signUp = await gql<{ signUp: { user: { email: string; role: string } } }>(SIGN_UP, {
      input: MOHAMED,
    });

    expect(signUp.body.data?.signUp.user).toMatchObject({
      email: 'mohamed@example.com',
      name: 'Mohamed',
      role: 'ADMIN',
    });
    expect(String(signUp.cookies)).toMatch(
      /^session=.+; Max-Age=604800; Path=\/;.*HttpOnly; SameSite=Lax/,
    );
    expect((await gql<{ me: { email: string } }>(ME)).body.data?.me.email).toBe(
      'mohamed@example.com',
    );
    expect((await gql(JOBS)).body.errors).toBeUndefined();

    const stored = await t.prisma.user.findFirstOrThrow();
    expect(stored.passwordHash).toMatch(/^\$argon2id\$/);
  });

  it('makes later accounts regular users who import with their own token', async () => {
    await browser()(SIGN_UP, { input: MOHAMED });
    const gql = browser();

    const signUp = await gql<{ signUp: { user: { role: string } } }>(SIGN_UP, { input: VISITOR });

    expect(signUp.body.data?.signUp.user.role).toBe('USER');
    expect((await gql(JOBS)).body.errors).toBeUndefined();
    // No admin-only gate any more: without a token of their own the import says what to do.
    expect((await gql(SYNC)).body.errors?.[0]?.extensions?.['apiCode']).toBe(
      'JOBHUNTER_TOKEN_MISSING',
    );
    // Their saved searches are their own, so the list starts empty.
    expect((await gql(SAVED)).body).toMatchObject({ data: { savedSearches: [] } });
  });

  it('refuses a second account with the same email, whatever its case', async () => {
    await browser()(SIGN_UP, { input: MOHAMED });

    const again = await browser()(SIGN_UP, {
      input: { ...VISITOR, email: 'MOHAMED@example.com' },
    });

    expect(again.body.errors?.[0]?.message).toBe('An account with this email already exists');
  });

  it('checks the sign-up form', async () => {
    const res = await browser()(SIGN_UP, {
      input: { name: ' ', email: 'not-an-email', password: 'short' },
    });

    expect(res.body.errors?.[0]?.message).toBe(
      'Enter your name (up to 80 characters); Enter a valid email address; Use a password of at least 8 characters',
    );
    expect(await t.prisma.user.count()).toBe(0);
  });

  it('logs in with the right password and gives the same answer for any wrong one', async () => {
    await browser()(SIGN_UP, { input: MOHAMED });

    const wrongPassword = await browser()(LOG_IN, {
      input: { email: MOHAMED.email, password: 'nope-nope' },
    });
    const unknownEmail = await browser()(LOG_IN, {
      input: { email: 'nobody@example.com', password: MOHAMED.password },
    });
    expect(wrongPassword.body.errors?.[0]?.message).toBe('Wrong email or password');
    // The web app shows the code in the language you picked; the message is the fallback.
    expect(wrongPassword.body.errors?.[0]?.extensions).toMatchObject({
      apiCode: 'WRONG_LOGIN',
      apiParams: {},
    });
    expect(unknownEmail.body.errors?.[0]?.message).toBe('Wrong email or password');

    const gql = browser();
    const ok = await gql<{ logIn: { user: { role: string } } }>(LOG_IN, {
      input: { email: 'MOHAMED@example.com', password: MOHAMED.password },
    });
    expect(ok.body.data?.logIn.user.role).toBe('ADMIN');
    expect((await gql(SAVED)).body.errors).toBeUndefined();
  });

  it('logs out by clearing the cookie', async () => {
    const gql = browser();
    await gql(SIGN_UP, { input: MOHAMED });

    const out = await gql(LOG_OUT);

    expect(String(out.cookies)).toMatch(/^session=; Path=\/; Expires=Thu, 01 Jan 1970/);
    expect((await gql<{ me: null }>(ME)).body.data?.me).toBeNull();
    expect((await gql(JOBS)).body.errors?.[0]?.message).toBe('Please log in');
  });

  it('ends the login on the server, so a copied cookie stops working too', async () => {
    const res = await request(t.server)
      .post('/graphql')
      .send({ query: SIGN_UP, variables: { input: MOHAMED } });
    const cookie = String((res.headers['set-cookie'] as unknown as string[])[0]).split(';')[0]!;
    // A second login on another device.
    const phone = browser();
    await phone(LOG_IN, { input: { email: 'mohamed@example.com', password: MOHAMED.password } });
    const asCopy = () =>
      request(t.server).post('/graphql').set('Cookie', cookie).send({ query: ME });
    expect(((await asCopy()).body as GqlResult<{ me: { id: number } }>).data?.me).not.toBeNull();
    expect(await t.prisma.session.count()).toBe(2);

    await request(t.server).post('/graphql').set('Cookie', cookie).send({ query: LOG_OUT });

    expect(((await asCopy()).body as GqlResult<{ me: null }>).data?.me).toBeNull();
    // The other device stays logged in.
    expect((await phone<{ me: { id: number } }>(ME)).body.data?.me).not.toBeNull();
    expect(await t.prisma.session.count()).toBe(1);
  });

  it('forgets logins whose 7 days are over', async () => {
    await browser()(SIGN_UP, { input: MOHAMED });
    const auth = t.app.get(AuthService);
    expect(await auth.forgetOldSessions(new Date())).toBe(0);
    expect(await auth.forgetOldSessions(new Date(Date.now() + 8 * 24 * 60 * 60 * 1000))).toBe(1);
  });

  it('shows the first-login steps to a new account until it finishes them', async () => {
    const gql = browser();
    await gql(SIGN_UP, { input: MOHAMED });
    const ONBOARDED = `query { me { onboarded } }`;
    expect((await gql<{ me: { onboarded: boolean } }>(ONBOARDED)).body.data?.me).toEqual({
      onboarded: false,
    });
    const done = await gql<{ finishOnboarding: { onboarded: boolean } }>(
      `mutation { finishOnboarding { onboarded } }`,
    );
    expect(done.body.data?.finishOnboarding).toEqual({ onboarded: true });
    expect((await gql<{ me: { onboarded: boolean } }>(ONBOARDED)).body.data?.me).toEqual({
      onboarded: true,
    });
    expect(
      (await t.anonymous(`mutation { finishOnboarding { onboarded } }`)).errors?.[0]?.message,
    ).toBe('Please log in');
  });

  it('saves the language you pick, and only languages the app has', async () => {
    const gql = browser();
    await gql(SIGN_UP, { input: MOHAMED });
    expect(
      (await gql<{ me: { locale: string } }>(`query { me { locale } }`)).body.data?.me,
    ).toEqual({
      locale: 'en',
    });

    const set = await gql<{ setLocale: { locale: string } }>(SET_LOCALE, { locale: 'de' });
    expect(set.body.data?.setLocale).toEqual({ locale: 'de' });
    expect(
      (await gql<{ me: { locale: string } }>(`query { me { locale } }`)).body.data?.me,
    ).toEqual({
      locale: 'de',
    });

    const wrong = await gql(SET_LOCALE, { locale: 'xx' });
    expect(wrong.body.errors?.[0]?.message).toBe('Pick one of: en, de');
    expect((await t.anonymous(SET_LOCALE, { locale: 'de' })).errors?.[0]?.message).toBe(
      'Please log in',
    );
  });

  it('keeps the language the sign-up page was in, and only languages the app has', async () => {
    const gql = browser();
    const res = await gql<{ signUp: { user: { locale: string } } }>(
      `mutation ($input: SignUpInput!) { signUp(input: $input) { user { locale } } }`,
      { input: { ...MOHAMED, locale: 'de' } },
    );
    expect(res.body.data?.signUp.user).toEqual({ locale: 'de' });

    const wrong = await browser()(SIGN_UP, { input: { ...VISITOR, locale: 'xx' } });
    expect(wrong.body.errors).toBeDefined();
  });

  it('ignores a forged session cookie', async () => {
    const forged = await request(t.server)
      .post('/graphql')
      .set('Cookie', 'session=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOjEsInJvbGUiOiJBRE1JTiJ9.forged')
      .send({ query: JOBS });

    expect((forged.body as GqlResult<unknown>).errors?.[0]?.message).toBe('Please log in');
  });
});
