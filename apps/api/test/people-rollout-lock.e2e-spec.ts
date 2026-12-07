import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { TestApp } from './helpers';
import { createTestApp, resetDatabase, seedTestUsers } from './helpers';

const SET = `mutation ($input: UpdateAppSettingsInput!) {
  updateAppSettings(input: $input) { peopleRollout outreachRollout peopleLocked }
}`;
const SETTINGS = `query { appSettings { peopleRollout outreachRollout peopleLocked } }`;
const ALLOW = `mutation ($input: SetPeopleAllowedInput!) {
  setPeopleAllowed(input: $input) { id peopleAllowed peopleAllowedAt peopleAllowedByName }
}`;
const USERS = `query { adminUsers { id peopleAllowed peopleAllowedAt peopleAllowedByName } }`;
const ENABLED = `query { peopleEnabled outreachEnabled }`;

interface Settings {
  peopleRollout: string;
  outreachRollout: string;
  peopleLocked: boolean;
}
interface Allowed {
  id: number;
  peopleAllowed: boolean;
  peopleAllowedAt: string | null;
  peopleAllowedByName: string | null;
}

/** People rollout controls (design v4, PR 5): locked steps, the allowlist record and its cap. */
describe('People rollout lock and allowlist', () => {
  let t: TestApp;

  beforeAll(async () => {
    // The lock is on, as on a server where the owner has not unlocked it.
    t = await createTestApp({ PEOPLE_EVERYONE_UNLOCKED: 'false' });
  });
  afterAll(async () => {
    process.env['PEOPLE_EVERYONE_UNLOCKED'] = 'true';
    await t.app.close();
  });
  beforeEach(async () => {
    process.env['PEOPLE_EVERYONE_UNLOCKED'] = 'false';
    await resetDatabase(t.prisma);
    await seedTestUsers(t.prisma);
  });
  afterEach(() => {
    process.env['PEOPLE_EVERYONE_UNLOCKED'] = 'false';
  });

  const code = (res: { errors?: { extensions?: Record<string, unknown> }[] }) =>
    res.errors?.[0]?.extensions?.['apiCode'];

  it('refuses People for everyone and Outreach past admins while locked', async () => {
    expect((await t.gql<{ appSettings: Settings }>(SETTINGS)).data?.appSettings).toEqual({
      peopleRollout: 'ADMINS',
      outreachRollout: 'ADMINS',
      peopleLocked: true,
    });
    for (const input of [
      { peopleRollout: 'EVERYONE' },
      { outreachRollout: 'ALLOWLIST' },
      { outreachRollout: 'EVERYONE' },
    ]) {
      expect(code(await t.gql(SET, { input }))).toBe('ROLLOUT_LOCKED');
    }
    // Nothing changed.
    const row = await t.prisma.appSetting.findUnique({ where: { id: 1 } });
    expect(row?.peopleRollout ?? 'ADMINS').toBe('ADMINS');

    // Steps below the lock still work.
    const ok = await t.gql<{ updateAppSettings: Settings }>(SET, {
      input: { peopleRollout: 'ALLOWLIST', outreachRollout: 'OFF' },
    });
    expect(ok.errors).toBeUndefined();
    expect(ok.data?.updateAppSettings.peopleRollout).toBe('ALLOWLIST');
  });

  it('allows the locked steps once the owner unlocks them', async () => {
    process.env['PEOPLE_EVERYONE_UNLOCKED'] = 'true';
    const res = await t.gql<{ updateAppSettings: Settings }>(SET, {
      input: { peopleRollout: 'EVERYONE', outreachRollout: 'EVERYONE' },
    });
    expect(res.errors).toBeUndefined();
    expect(res.data?.updateAppSettings).toEqual({
      peopleRollout: 'EVERYONE',
      outreachRollout: 'EVERYONE',
      peopleLocked: false,
    });
    const user = await t.asUser<{ peopleEnabled: boolean; outreachEnabled: boolean }>(ENABLED);
    expect(user.data).toEqual({ peopleEnabled: true, outreachEnabled: true });
  });

  it('treats an old saved Everyone as the allowlist while locked', async () => {
    await t.prisma.appSetting.upsert({
      where: { id: 1 },
      create: { id: 1, peopleRollout: 'EVERYONE', outreachRollout: 'EVERYONE' },
      update: { peopleRollout: 'EVERYONE', outreachRollout: 'EVERYONE' },
    });
    // Not ticked: no People. Outreach falls back to admins only.
    expect((await t.asUser<{ peopleEnabled: boolean }>(ENABLED)).data).toEqual({
      peopleEnabled: false,
      outreachEnabled: false,
    });
    await t.prisma.user.update({ where: { id: 2 }, data: { peopleAllowed: true } });
    expect((await t.asUser<{ peopleEnabled: boolean }>(ENABLED)).data).toEqual({
      peopleEnabled: true,
      outreachEnabled: false,
    });
    expect((await t.gql<{ peopleEnabled: boolean }>(ENABLED)).data).toEqual({
      peopleEnabled: true,
      outreachEnabled: true,
    });
  });

  it('records who added an account and when, tells them in the bell, and clears it on removal', async () => {
    const added = await t.gql<{ setPeopleAllowed: Allowed }>(ALLOW, {
      input: { userId: 2, allowed: true },
    });
    expect(added.errors).toBeUndefined();
    expect(added.data?.setPeopleAllowed).toMatchObject({
      id: 2,
      peopleAllowed: true,
      peopleAllowedByName: 'Admin',
    });
    expect(added.data?.setPeopleAllowed.peopleAllowedAt).toEqual(expect.any(String));
    const row = await t.prisma.user.findUniqueOrThrow({ where: { id: 2 } });
    expect(row.peopleAllowedBy).toBe(1);

    const notes = await t.prisma.notification.findMany({ where: { userId: 2 } });
    expect(notes.map((n) => n.kind)).toEqual(['PEOPLE_ALLOWED']);
    // The note names nobody.
    expect(notes[0]?.data).toMatchObject({ searchName: '', jobs: [] });

    // Ticking again changes nothing and sends no second note.
    await t.gql(ALLOW, { input: { userId: 2, allowed: true } });
    expect(await t.prisma.notification.count({ where: { userId: 2 } })).toBe(1);

    const removed = await t.gql<{ setPeopleAllowed: Allowed }>(ALLOW, {
      input: { userId: 2, allowed: false },
    });
    expect(removed.data?.setPeopleAllowed).toEqual({
      id: 2,
      peopleAllowed: false,
      peopleAllowedAt: null,
      peopleAllowedByName: null,
    });
    const list = await t.gql<{ adminUsers: Allowed[] }>(USERS);
    expect(list.data?.adminUsers.find((u) => u.id === 2)?.peopleAllowedAt).toBeNull();
  });

  it('refuses the 11th account', async () => {
    await t.prisma.user.createMany({
      data: Array.from({ length: 11 }, (_, i) => ({
        id: 10 + i,
        email: `u${i}@example.com`,
        name: `U${i}`,
        passwordHash: 'x',
      })),
    });
    for (let i = 0; i < 10; i++) {
      const res = await t.gql(ALLOW, { input: { userId: 10 + i, allowed: true } });
      expect(res.errors).toBeUndefined();
    }
    const eleventh = await t.gql(ALLOW, { input: { userId: 20, allowed: true } });
    expect(code(eleventh)).toBe('ALLOWLIST_FULL');
    expect(eleventh.errors?.[0]?.extensions?.['apiParams']).toEqual({ max: 10 });
    expect(await t.prisma.user.count({ where: { peopleAllowed: true } })).toBe(10);

    // Taking one off makes room again.
    await t.gql(ALLOW, { input: { userId: 10, allowed: false } });
    expect((await t.gql(ALLOW, { input: { userId: 20, allowed: true } })).errors).toBeUndefined();
  });

  it('keeps summary, export and delete working after access is taken away', async () => {
    await t.gql(SET, { input: { peopleRollout: 'ALLOWLIST' } });
    await t.gql(ALLOW, { input: { userId: 2, allowed: true } });
    const company = await t.prisma.company.create({ data: { name: 'Acme GmbH' } });
    const contact = await t.prisma.contact.create({
      data: { userId: 2, companyId: company.id, name: 'Anna Example', nameKey: 'anna example' },
    });
    await t.gql(ALLOW, { input: { userId: 2, allowed: false } });
    expect((await t.asUser<{ peopleEnabled: boolean }>(ENABLED)).data?.peopleEnabled).toBe(false);

    const summary = await t.asUser<{ peopleSummary: { contacts: number } }>(
      `query { peopleSummary { contacts } }`,
    );
    expect(summary.data?.peopleSummary.contacts).toBe(1);
    const data = await t.asUser<{ myData: string }>(`query { myData }`);
    expect(data.errors).toBeUndefined();
    expect(data.data?.myData).toContain('Anna Example');

    const del = await t.asUser<{ deleteContact: boolean }>(
      `mutation { deleteContact(contactId: ${contact.id}) }`,
    );
    expect(del.data?.deleteContact).toBe(true);
    expect(await t.prisma.contact.count({ where: { userId: 2 } })).toBe(0);
  });
});
