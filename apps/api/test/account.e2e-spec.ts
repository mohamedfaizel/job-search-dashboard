import { ConfigService } from '@nestjs/config';
import { hash } from '@node-rs/argon2';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { GmailClient } from '../src/gmail/gmail.client';
import { encryptToken, tokenKey } from '../src/gmail/token-crypto';
import type { TestApp } from './helpers';
import { createTestApp, resetDatabase, seedTestUsers } from './helpers';

const MY_DATA = `query { myData }`;
const LAST_ADMIN = `query { amLastAdmin }`;
const DELETE = `mutation ($input: DeleteMyAccountInput!) { deleteMyAccount(input: $input) }`;

type Code = { errors?: { extensions?: Record<string, unknown> }[] };
const codeOf = (res: Code) => res.errors?.[0]?.extensions?.['apiCode'];

describe('Settings › Account', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.app.close();
  });
  beforeEach(async () => {
    await resetDatabase(t.prisma);
    await seedTestUsers(t.prisma);
    await t.prisma.user.update({
      where: { id: 2 },
      data: { passwordHash: await hash('secret-pw') },
    });
  });

  describe('download my data', () => {
    it('gives your own data, with file names but no files, keys or sign-ins', async () => {
      const key = tokenKey(t.app.get(ConfigService));
      await t.prisma.profile.create({
        data: {
          userId: 2,
          headline: 'Frontend developer',
          resumeFileName: 'cv.pdf',
          resumeFile: Buffer.from('%PDF-secret-bytes'),
        },
      });
      await t.prisma.story.create({ data: { userId: 2, title: 'Shipped it', situation: 'x' } });
      await t.prisma.story.create({ data: { userId: 1, title: 'Admin story', situation: 'y' } });
      await t.prisma.apiKey.create({
        data: { userId: 2, kind: 'ANTHROPIC', secret: 'enc-secret-value', last4: 'abcd' },
      });
      await t.prisma.gmailAccount.create({
        data: { userId: 2, email: 'u@gmail.com', refreshToken: encryptToken('gmail-token', key) },
      });

      const res = await t.asUser<{ myData: string }>(MY_DATA);

      expect(res.errors).toBeUndefined();
      const text = res.data?.myData ?? '';
      const data = JSON.parse(text) as Record<string, unknown>;
      expect(data).toMatchObject({
        id: 2,
        email: 'user@example.com',
        profile: { headline: 'Frontend developer', resumeFileName: 'cv.pdf' },
        stories: [expect.objectContaining({ title: 'Shipped it' })],
        apiKeys: [expect.objectContaining({ kind: 'ANTHROPIC', key: 'saved' })],
        gmailAccounts: [expect.objectContaining({ email: 'u@gmail.com', signIn: 'saved' })],
      });
      for (const secret of [
        'passwordHash',
        'totpSecret',
        'totpBackup',
        'resumeFile"',
        'enc-secret-value',
        'refreshToken',
        'Admin story',
      ]) {
        expect(text).not.toContain(secret);
      }
    });

    it('needs a login', async () => {
      const res = await t.anonymous(MY_DATA);
      expect(res.errors?.[0]?.extensions?.['code']).toBe('UNAUTHENTICATED');
    });
  });

  describe('delete my account', () => {
    it('needs your own email and the right password', async () => {
      const wrongPassword = await t.asUser(DELETE, {
        input: { email: 'user@example.com', password: 'nope' },
      });
      const wrongEmail = await t.asUser(DELETE, {
        input: { email: 'admin@example.com', password: 'secret-pw' },
      });

      expect(codeOf(wrongPassword)).toBe('WRONG_LOGIN');
      expect(codeOf(wrongEmail)).toBe('WRONG_LOGIN');
      expect(await t.prisma.user.count({ where: { id: 2 } })).toBe(1);
    });

    it('deletes everything at once, gives the pool key back and ends every login', async () => {
      const key = tokenKey(t.app.get(ConfigService));
      await t.prisma.poolKey.create({
        data: { secret: 'enc', fingerprint: 'fp', userId: 2, assignedAt: new Date(), used: 40 },
      });
      await t.prisma.session.create({
        data: { id: 'phone', userId: 2, expiresAt: new Date(Date.now() + 86_400_000) },
      });
      await t.prisma.gmailAccount.create({
        data: { userId: 2, email: 'u@gmail.com', refreshToken: encryptToken('gmail-token', key) },
      });
      const revoke = vi.spyOn(t.app.get(GmailClient), 'revoke').mockResolvedValue();

      const res = await request(t.server)
        .post('/graphql')
        .set('Cookie', t.cookieFor('USER'))
        .send({
          query: DELETE,
          variables: { input: { email: ' User@Example.com ', password: 'secret-pw' } },
        });

      expect(res.body).toEqual({ data: { deleteMyAccount: true } });
      // The cookie is cleared in this browser.
      expect(String(res.headers['set-cookie'])).toMatch(/session=;/);
      expect(await t.prisma.user.count({ where: { id: 2 } })).toBe(0);
      expect(await t.prisma.session.count()).toBe(0);
      expect(await t.prisma.gmailAccount.count()).toBe(0);
      expect(revoke).toHaveBeenCalledWith('gmail-token');
      expect(await t.prisma.poolKey.findFirst()).toMatchObject({
        userId: null,
        assignedAt: null,
        used: 0,
      });
    });

    it('keeps the last admin, so the app always has one', async () => {
      await t.prisma.user.update({
        where: { id: 1 },
        data: { passwordHash: await hash('admin-pw') },
      });

      expect((await t.gql<{ amLastAdmin: boolean }>(LAST_ADMIN)).data?.amLastAdmin).toBe(true);
      expect((await t.asUser<{ amLastAdmin: boolean }>(LAST_ADMIN)).data?.amLastAdmin).toBe(false);
      const blocked = await t.gql(DELETE, {
        input: { email: 'admin@example.com', password: 'admin-pw' },
      });
      expect(codeOf(blocked)).toBe('LAST_ADMIN');

      // With another admin who can log in, the first one may go.
      await t.prisma.user.update({ where: { id: 2 }, data: { role: 'ADMIN' } });
      expect((await t.gql<{ amLastAdmin: boolean }>(LAST_ADMIN)).data?.amLastAdmin).toBe(false);
      const ok = await t.gql(DELETE, {
        input: { email: 'admin@example.com', password: 'admin-pw' },
      });
      expect(ok.errors).toBeUndefined();
      expect(await t.prisma.user.count({ where: { id: 1 } })).toBe(0);
    });
  });
});
