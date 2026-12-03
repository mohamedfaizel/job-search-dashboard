import { createHash } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PeopleService } from '../src/people/people.service';
import type { TestApp } from './helpers';
import { createTestApp, resetDatabase, seedTestUsers } from './helpers';

const ADD = `mutation ($input: AddContactInput!) { addContact(input: $input) { id sameNameIds } }`;
const PEOPLE = `query ($jobId: ID!) { jobPeople(jobId: $jobId) { contacts { id sameNameIds possiblySame } } }`;
const SENT = `mutation ($input: OutreachDraftInput!) { markOutreachSent(input: $input, sent: true) }`;
const BLOCK = `mutation ($id: Int!) { blockContact(contactId: $id) }`;
const UNBLOCK = `mutation ($email: String!) { unblockEmail(email: $email) }`;
const CLEAR = `mutation { clearBlockedContacts }`;
const SEPARATE = `mutation ($id: Int!) { keepContactsSeparate(contactId: $id) }`;
const MERGE = `mutation ($keep: Int!, $merge: Int!) { mergeContacts(keepId: $keep, mergeId: $merge) }`;
const SUMMARY = `query { peopleSummary { blocked } }`;
const SWITCH_OFF = `mutation { updateAppSettings(input: { peopleRollout: OFF }) { peopleRollout } }`;
const ROLLOUT = `mutation { updateAppSettings(input: { peopleRollout: EVERYONE }) { peopleRollout } }`;

const DAY = 24 * 60 * 60 * 1000;
type Res = { errors?: { extensions?: Record<string, unknown> }[] };
const codeOf = (res: Res) => res.errors?.[0]?.extensions?.['apiCode'];

describe('People Intelligence › retention and blocked list (M1, M5, L1, L2, L3, L5)', () => {
  let t: TestApp;
  let people: PeopleService;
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
    companyId = (await t.prisma.company.create({ data: { name: 'Acme GmbH' } })).id;
  });

  const job = async (n: number, userId = 1, company = companyId) => {
    const row = await t.prisma.job.create({
      data: { source: 'MANUAL', title: `Dev ${n}`, companyId: company, postedAt: new Date() },
    });
    await t.prisma.userJob.create({ data: { userId, jobId: row.id } });
    return row.id;
  };

  const add = async (jobId: string, name: string, email?: string, as = t.gql) => {
    const res = await as<{ addContact: { id: number; sameNameIds: number[] } }>(ADD, {
      input: { jobId, name, email, url: 'https://acme.de/team' },
    });
    expect(res.errors).toBeUndefined();
    return res.data!.addContact;
  };

  const age = async (contactId: number, days: number) => {
    await t.prisma.contact.update({
      where: { id: contactId },
      data: { lastActivityAt: new Date(Date.now() - days * DAY) },
    });
  };

  describe('M1: writing to someone, and their reply, keep them', () => {
    it('"I sent it" starts the 90 days again', async () => {
      const jobId = await job(1);
      const anna = await add(jobId, 'Anna Schmidt', 'anna@acme.de');
      await age(anna.id, 85);
      expect((await t.gql(SENT, { input: { jobId, contactId: anna.id } })).errors).toBeUndefined();
      const row = await t.prisma.contact.findUniqueOrThrow({ where: { id: anna.id } });
      expect(Date.now() - row.lastActivityAt.getTime()).toBeLessThan(60_000);
      // Ten days later the person you wrote to is still there.
      expect(await people.sweepExpired(new Date(Date.now() + 10 * DAY))).toBe(0);
    });

    it('a reply from their address in the last 90 days keeps them; an old one does not', async () => {
      const jobId = await job(1);
      const anna = await add(jobId, 'Anna Schmidt', 'anna@acme.de');
      await age(anna.id, 120);
      const account = await t.prisma.gmailAccount.create({
        data: { userId: 1, email: 'me@gmail.com', refreshToken: 'x' },
      });
      const mail = await t.prisma.mailSuggestion.create({
        data: {
          userId: 1,
          accountId: account.id,
          jobId,
          messageId: 'm1',
          fromAddress: 'Anna Schmidt <Anna@Acme.de>',
          subject: 'Re: Dev 1',
          snippet: 'Thanks',
          receivedAt: new Date(Date.now() - 20 * DAY),
          status: 'INTERVIEWING',
        },
      });
      expect(await people.sweepExpired(new Date())).toBe(0);

      await t.prisma.mailSuggestion.update({
        where: { id: mail.id },
        data: { receivedAt: new Date(Date.now() - 100 * DAY) },
      });
      expect(await people.sweepExpired(new Date())).toBe(1);
    });

    it('another user’s mail from that address never keeps your contact', async () => {
      const jobId = await job(1);
      const anna = await add(jobId, 'Anna Schmidt', 'anna@acme.de');
      await age(anna.id, 120);
      const account = await t.prisma.gmailAccount.create({
        data: { userId: 2, email: 'other@gmail.com', refreshToken: 'x' },
      });
      await t.prisma.mailSuggestion.create({
        data: {
          userId: 2,
          accountId: account.id,
          jobId,
          messageId: 'm2',
          fromAddress: 'anna@acme.de',
          subject: 'Hi',
          snippet: 'Hi',
          receivedAt: new Date(),
          status: 'APPLIED',
        },
      });
      expect(await people.sweepExpired(new Date())).toBe(1);
    });
  });

  describe('M5: undoing "do not contact"', () => {
    it('unblocks one email, so that person can be added again; other users are untouched', async () => {
      await t.gql(ROLLOUT);
      const jobId = await job(1);
      const theirs = await job(2, 2);
      const anna = await add(jobId, 'Anna Schmidt', 'anna@acme.de');
      const hers = await add(theirs, 'Anna Schmidt', 'anna@acme.de', t.asUser);
      await t.gql(BLOCK, { id: anna.id });
      await t.asUser(BLOCK, { id: hers.id });
      expect(
        codeOf(
          await t.gql(ADD, {
            input: { jobId, name: 'Anna Schmidt', email: 'anna@acme.de', url: 'https://acme.de/x' },
          }),
        ),
      ).toBe('CONTACT_SUPPRESSED');

      const res = await t.gql<{ unblockEmail: number }>(UNBLOCK, { email: ' ANNA@acme.de ' });
      expect(res.data?.unblockEmail).toBe(1);
      // The name block at this company stays until you clear the list.
      expect(
        codeOf(
          await t.gql(ADD, { input: { jobId, name: 'Anna Schmidt', url: 'https://acme.de/x' } }),
        ),
      ).toBe('CONTACT_SUPPRESSED');
      expect(
        (await t.gql<{ unblockEmail: number }>(UNBLOCK, { email: 'nobody@acme.de' })).data
          ?.unblockEmail,
      ).toBe(0);
      expect(codeOf(await t.gql(UNBLOCK, { email: 'not-an-email' }))).toBe('CONTACT_EMAIL_INVALID');
      expect(await t.prisma.contactSuppression.count({ where: { userId: 2 } })).toBe(2);
    });

    it('clears the whole list, even when People is switched off', async () => {
      const jobId = await job(1);
      const anna = await add(jobId, 'Anna Schmidt', 'anna@acme.de');
      await t.gql(BLOCK, { id: anna.id });
      await t.gql(SWITCH_OFF);

      const res = await t.gql<{ clearBlockedContacts: number }>(CLEAR);
      expect(res.data?.clearBlockedContacts).toBe(2);
      const summary = await t.gql<{ peopleSummary: { blocked: number } }>(SUMMARY);
      expect(summary.data?.peopleSummary.blocked).toBe(0);
    });
  });

  describe('L1: Keep separate is remembered', () => {
    it('survives a reload, and a new person with the same name is still asked about', async () => {
      const one = await job(1);
      const two = await job(2);
      const a = await add(one, 'Anna Schmidt');
      const b = await add(two, 'Anna Schmidt');
      expect(b.sameNameIds).toEqual([a.id]);

      expect(
        (await t.gql<{ keepContactsSeparate: number }>(SEPARATE, { id: b.id })).data
          ?.keepContactsSeparate,
      ).toBe(1);
      const after = await t.gql<{
        jobPeople: { contacts: { id: number; sameNameIds: number[]; possiblySame: number }[] };
      }>(PEOPLE, { jobId: two });
      expect(after.data?.jobPeople.contacts[0]).toMatchObject({ sameNameIds: [], possiblySame: 0 });

      // A third Anna found later is a new question.
      const three = await job(3);
      const c = await add(three, 'Anna Schmidt');
      expect(c.sameNameIds.sort()).toEqual([a.id, b.id].sort());
      // Saved again is no new row; deleting a person removes their pairs.
      expect(
        (await t.gql<{ keepContactsSeparate: number }>(SEPARATE, { id: b.id })).data
          ?.keepContactsSeparate,
      ).toBe(1);
      await t.prisma.contact.delete({ where: { id: a.id } });
      expect(await t.prisma.contactSeparate.count()).toBe(1);
    });

    it('never touches another user’s people', async () => {
      await t.gql(ROLLOUT);
      const mine = await add(await job(1), 'Anna Schmidt');
      expect(codeOf(await t.asUser(SEPARATE, { id: mine.id }))).toBe('CONTACT_NOT_FOUND');
    });
  });

  describe('L2: blocking someone with no company and no email', () => {
    it('blocks them at the companies of their jobs, so a new search does not bring them back', async () => {
      const jobId = await job(1);
      const tom = await add(jobId, 'Tom Weber');
      await t.prisma.contact.update({ where: { id: tom.id }, data: { companyId: null } });
      expect((await t.gql(BLOCK, { id: tom.id })).errors).toBeUndefined();
      expect(await t.prisma.contactSuppression.count()).toBe(1);
      expect(
        codeOf(await t.gql(ADD, { input: { jobId, name: 'Tom Weber', url: 'https://acme.de/x' } })),
      ).toBe('CONTACT_SUPPRESSED');
    });

    it('blocks by name at any company when they have no job left either', async () => {
      const jobId = await job(1);
      const tom = await add(jobId, 'Tom Weber');
      await t.prisma.contact.update({ where: { id: tom.id }, data: { companyId: null } });
      await t.prisma.contactJob.deleteMany({ where: { contactId: tom.id } });
      expect((await t.gql(BLOCK, { id: tom.id })).errors).toBeUndefined();
      expect(await t.prisma.contactSuppression.count()).toBe(1);
      const other = (await t.prisma.company.create({ data: { name: 'Beta AG' } })).id;
      const elsewhere = await job(2, 1, other);
      expect(
        codeOf(
          await t.gql(ADD, {
            input: { jobId: elsewhere, name: 'Tom Weber', url: 'https://beta.de/x' },
          }),
        ),
      ).toBe('CONTACT_SUPPRESSED');
    });
  });

  describe('L3: merging keeps the newer "I sent it" date', () => {
    it('copies sentAt and keeps the newer one on a shared job', async () => {
      const one = await job(1);
      const two = await job(2);
      const a = await add(one, 'Anna Schmidt', 'anna@acme.de');
      const b = await add(two, 'Anna Schmidt');
      // b is also on job one, with a newer date there.
      await t.prisma.contactJob.create({
        data: { contactId: b.id, jobId: one, userId: 1, roleKind: 'OTHER' },
      });
      const older = new Date('2026-11-01T10:00:00Z');
      const newer = new Date('2026-11-20T10:00:00Z');
      const onTwo = new Date('2026-11-05T10:00:00Z');
      await t.prisma.contactJob.update({
        where: { contactId_jobId: { contactId: a.id, jobId: one } },
        data: { sentAt: older },
      });
      await t.prisma.contactJob.update({
        where: { contactId_jobId: { contactId: b.id, jobId: one } },
        data: { sentAt: newer },
      });
      await t.prisma.contactJob.update({
        where: { contactId_jobId: { contactId: b.id, jobId: two } },
        data: { sentAt: onTwo },
      });

      expect((await t.gql(MERGE, { keep: a.id, merge: b.id })).errors).toBeUndefined();
      const links = await t.prisma.contactJob.findMany({ where: { contactId: a.id } });
      expect(links.find((l) => l.jobId === one)?.sentAt).toEqual(newer);
      expect(links.find((l) => l.jobId === two)?.sentAt).toEqual(onTwo);
    });
  });

  describe('L5: the blocked code is an HMAC with a server secret', () => {
    it('is not a plain SHA-256, and old SHA-256 entries still block and can be removed', async () => {
      const jobId = await job(1);
      const anna = await add(jobId, 'Anna Schmidt', 'anna@acme.de');
      await t.gql(BLOCK, { id: anna.id });
      const plain = createHash('sha256').update('email:anna@acme.de').digest('hex');
      const stored = await t.prisma.contactSuppression.findMany({ select: { keyHash: true } });
      expect(stored).toHaveLength(2);
      expect(stored.map((s) => s.keyHash)).not.toContain(plain);
      expect(JSON.stringify(stored)).not.toContain('anna');

      // An entry from before this change (plain SHA-256) still blocks.
      await t.gql(CLEAR);
      const legacy = createHash('sha256').update('email:lena@acme.de').digest('hex');
      await t.prisma.contactSuppression.create({
        data: { userId: 1, keyHash: legacy, reason: 'USER' },
      });
      expect(
        codeOf(
          await t.gql(ADD, {
            input: { jobId, name: 'Lena Braun', email: 'lena@acme.de', url: 'https://acme.de/x' },
          }),
        ),
      ).toBe('CONTACT_SUPPRESSED');
      expect(
        (await t.gql<{ unblockEmail: number }>(UNBLOCK, { email: 'lena@acme.de' })).data
          ?.unblockEmail,
      ).toBe(1);
    });
  });
});
