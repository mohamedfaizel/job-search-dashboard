import { hash } from '@node-rs/argon2';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PeopleService } from '../src/people/people.service';
import type { TestApp } from './helpers';
import { createTestApp, resetDatabase, seedTestUsers } from './helpers';

const ENABLED = `query { peopleEnabled }`;
const SET_ROLLOUT = `mutation ($input: UpdateAppSettingsInput!) { updateAppSettings(input: $input) { peopleRollout } }`;
const MY_DATA = `query { myData }`;
const DELETE = `mutation ($input: DeleteMyAccountInput!) { deleteMyAccount(input: $input) }`;
const DAY = 24 * 60 * 60 * 1000;

describe('People Intelligence foundations', () => {
  let t: TestApp;
  let people: PeopleService;
  let jobId: string;
  let companyId: number;

  beforeAll(async () => {
    t = await createTestApp();
    people = t.app.get(PeopleService);
  });
  afterAll(async () => {
    await t.app.close();
  });
  beforeEach(async () => {
    await resetDatabase(t.prisma);
    await seedTestUsers(t.prisma);
    const company = await t.prisma.company.create({ data: { name: 'Acme GmbH' } });
    companyId = company.id;
    const job = await t.prisma.job.create({
      data: {
        source: 'MANUAL',
        title: 'Frontend Developer',
        companyId,
        postedAt: new Date(),
      },
    });
    jobId = job.id;
  });

  /** A contact for `userId` on the job, last active `daysAgo` days ago. */
  const contact = async (userId: number, name: string, daysAgo: number) =>
    t.prisma.contact.create({
      data: {
        userId,
        companyId,
        name,
        nameKey: name.toLowerCase(),
        lastActivityAt: new Date(Date.now() - daysAgo * DAY),
        // The link's userId comes from the contact (one shared key, L11).
        jobs: { create: { jobId, roleKind: 'JOB_AD' } },
        evidence: {
          create: {
            jobId,
            source: 'JOB_AD',
            url: 'https://acme.example/jobs/1',
            quote: `Contact: ${name}`,
            quoteHash: `h-${name}`,
          },
        },
      },
    });

  describe('rollout', () => {
    it('starts with admins only', async () => {
      const admin = await t.gql<{ peopleEnabled: boolean }>(ENABLED);
      const user = await t.asUser<{ peopleEnabled: boolean }>(ENABLED);
      expect(admin.data?.peopleEnabled).toBe(true);
      expect(user.data?.peopleEnabled).toBe(false);
    });

    it('lets allowlisted users in, and OFF switches it off for everyone', async () => {
      await t.prisma.user.update({ where: { id: 2 }, data: { peopleAllowed: true } });
      const set = await t.gql<{ updateAppSettings: { peopleRollout: string } }>(SET_ROLLOUT, {
        input: { peopleRollout: 'ALLOWLIST' },
      });
      expect(set.data?.updateAppSettings.peopleRollout).toBe('ALLOWLIST');
      expect((await t.asUser<{ peopleEnabled: boolean }>(ENABLED)).data?.peopleEnabled).toBe(true);

      await t.gql(SET_ROLLOUT, { input: { peopleRollout: 'OFF' } });
      expect((await t.gql<{ peopleEnabled: boolean }>(ENABLED)).data?.peopleEnabled).toBe(false);
      await expect(people.assertEnabled(1)).rejects.toThrow();
    });

    it('an admin ticks accounts for the allowlist on the Admin page', async () => {
      const ALLOW = `mutation ($input: SetPeopleAllowedInput!) {
        setPeopleAllowed(input: $input) { id peopleAllowed }
      }`;
      await t.gql(SET_ROLLOUT, { input: { peopleRollout: 'ALLOWLIST' } });
      expect((await t.asUser<{ peopleEnabled: boolean }>(ENABLED)).data?.peopleEnabled).toBe(false);

      const res = await t.gql<{ setPeopleAllowed: { id: number; peopleAllowed: boolean } }>(ALLOW, {
        input: { userId: 2, allowed: true },
      });
      expect(res.data?.setPeopleAllowed).toEqual({ id: 2, peopleAllowed: true });
      expect((await t.asUser<{ peopleEnabled: boolean }>(ENABLED)).data?.peopleEnabled).toBe(true);
      const list = await t.gql<{ adminUsers: { id: number; peopleAllowed: boolean }[] }>(
        `query { adminUsers { id peopleAllowed } }`,
      );
      expect(list.data?.adminUsers.find((u) => u.id === 2)?.peopleAllowed).toBe(true);

      // Not for normal users, and not on your own account.
      expect(
        (await t.asUser(ALLOW, { input: { userId: 2, allowed: false } })).errors,
      ).toBeDefined();
      const self = await t.gql(ALLOW, { input: { userId: 1, allowed: false } });
      expect(self.errors?.[0]?.extensions?.['apiCode']).toBe('NOT_ON_YOURSELF');
    });

    it('only admins change the rollout', async () => {
      const res = await t.asUser(SET_ROLLOUT, { input: { peopleRollout: 'EVERYONE' } });
      expect(res.errors).toBeDefined();
      expect((await t.prisma.appSetting.findFirst())?.peopleRollout ?? 'ADMINS').toBe('ADMINS');
    });

    it('rejects an unknown rollout value', async () => {
      const res = await t.gql(SET_ROLLOUT, { input: { peopleRollout: 'SOMETIMES' } });
      expect(res.errors).toBeDefined();
    });

    it('needs a login', async () => {
      const res = await t.anonymous(ENABLED);
      expect(res.errors?.[0]?.extensions?.['code']).toBe('UNAUTHENTICATED');
    });
  });

  describe('my data and account deletion', () => {
    it('puts your contacts, proof and website in your download, never other users’', async () => {
      await contact(2, 'Anna Schmidt', 1);
      await contact(1, 'Admin Contact', 1);
      await t.prisma.companyWebsite.create({
        data: { userId: 2, companyId, url: 'https://acme.example' },
      });
      await t.prisma.contactSuppression.create({
        data: { userId: 2, keyHash: 'hash-1', reason: 'USER' },
      });

      const res = await t.asUser<{ myData: string }>(MY_DATA);
      const text = res.data?.myData ?? '';
      const data = JSON.parse(text) as Record<string, unknown>;

      expect(data).toMatchObject({
        contacts: [
          expect.objectContaining({
            name: 'Anna Schmidt',
            evidence: [expect.objectContaining({ quote: 'Contact: Anna Schmidt' })],
          }),
        ],
        companyWebsites: [expect.objectContaining({ url: 'https://acme.example' })],
        suppressions: [expect.objectContaining({ reason: 'USER' })],
      });
      expect(text).not.toContain('Admin Contact');
      expect(text).not.toContain('quoteHash');
    });

    it('deletes your contacts with your account, and keeps the shared company', async () => {
      await t.prisma.user.update({
        where: { id: 2 },
        data: { passwordHash: await hash('secret-pw') },
      });
      await contact(2, 'Anna Schmidt', 1);
      await contact(1, 'Admin Contact', 1);
      await t.prisma.companyWebsite.create({
        data: { userId: 2, companyId, url: 'https://acme.example' },
      });

      const res = await t.asUser(DELETE, {
        input: { email: 'user@example.com', password: 'secret-pw' },
      });

      expect(res.errors).toBeUndefined();
      expect(await t.prisma.contact.count({ where: { userId: 2 } })).toBe(0);
      expect(await t.prisma.contactJob.count({ where: { userId: 2 } })).toBe(0);
      expect(await t.prisma.companyWebsite.count()).toBe(0);
      expect(await t.prisma.contact.count({ where: { userId: 1 } })).toBe(1);
      expect(await t.prisma.company.count({ where: { id: companyId } })).toBe(1);
    });
  });

  describe('90-day retention', () => {
    it('deletes contacts older than 90 days with their proof, and keeps newer ones', async () => {
      const old = await contact(2, 'Old Contact', 91);
      await contact(2, 'New Contact', 10);
      await t.prisma.contactSuppression.create({
        data: { userId: 2, keyHash: 'hash-1', reason: 'OBJECTED', createdAt: new Date(0) },
      });

      const removed = await people.sweepExpired(new Date());

      expect(removed).toBe(1);
      expect(await t.prisma.contact.findUnique({ where: { id: old.id } })).toBeNull();
      expect(await t.prisma.contactEvidence.count({ where: { contactId: old.id } })).toBe(0);
      expect(await t.prisma.contact.count()).toBe(1);
      expect(await t.prisma.contactSuppression.count()).toBe(1);
      expect(await people.sweepExpired(new Date())).toBe(0);
    });

    it('keeps contacts while your application is active, or ended less than 90 days ago', async () => {
      const held = await contact(2, 'Held Contact', 200);
      await t.prisma.application.create({ data: { userId: 2, jobId, status: 'INTERVIEWING' } });
      expect(await people.sweepExpired(new Date())).toBe(0);

      await t.prisma.application.update({
        where: { userId_jobId: { userId: 2, jobId } },
        data: { status: 'REJECTED', statusChangedAt: new Date(Date.now() - 30 * DAY) },
      });
      expect(await people.sweepExpired(new Date())).toBe(0);

      await t.prisma.application.update({
        where: { userId_jobId: { userId: 2, jobId } },
        data: { statusChangedAt: new Date(Date.now() - 100 * DAY) },
      });
      expect(await people.sweepExpired(new Date())).toBe(1);
      expect(await t.prisma.contact.findUnique({ where: { id: held.id } })).toBeNull();
    });

    it('never keeps your contacts because of another user’s application', async () => {
      await contact(2, 'Old Contact', 120);
      await t.prisma.application.create({ data: { userId: 1, jobId, status: 'APPLIED' } });

      expect(await people.sweepExpired(new Date())).toBe(1);
    });

    it('deletes old search records too', async () => {
      await t.prisma.peopleSearch.create({ data: { userId: 2, jobId, status: 'DONE' } });
      await t.prisma.$executeRawUnsafe(
        `UPDATE "PeopleSearch" SET "updatedAt" = now() - interval '100 days'`,
      );
      await people.sweepExpired(new Date());
      expect(await t.prisma.peopleSearch.count()).toBe(0);
    });
  });
});
