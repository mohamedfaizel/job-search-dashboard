import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { TestApp } from './helpers';
import { createTestApp, resetDatabase, seedTestUsers } from './helpers';

const ADD = `mutation ($input: AddContactInput!) { addContact(input: $input) { id sameNameIds } }`;
const COUNTS = `query { jobPeopleCounts { jobId count } }`;
const SUMMARY = `query { peopleSummary { contacts jobs blocked } }`;
const HAS_DATA = `query { peopleSummary { hasData } }`;
const FIND = `mutation ($jobId: ID!) { findPeople(jobId: $jobId) { jobId } }`;
const DELETE = `mutation ($id: Int!) { deleteContact(contactId: $id) }`;
const BLOCK = `mutation ($id: Int!) { blockContact(contactId: $id) }`;
const DELETE_ALL = `mutation { deleteAllContacts }`;
const MERGE = `mutation ($keep: Int!, $merge: Int!) { mergeContacts(keepId: $keep, mergeId: $merge) }`;
const SET_STATE = `mutation ($input: SetContactStateInput!) { setContactState(input: $input) }`;
const ROLLOUT = `mutation { updateAppSettings(input: { peopleRollout: EVERYONE }) { peopleRollout } }`;
const SWITCH_OFF = `mutation { updateAppSettings(input: { peopleRollout: OFF }) { peopleRollout } }`;

type Code = { errors?: { extensions?: Record<string, unknown> }[] };
const codeOf = (res: Code) => res.errors?.[0]?.extensions?.['apiCode'];

describe('People Intelligence › managing your people', () => {
  let t: TestApp;
  let companyId: number;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.app.close();
  });
  beforeEach(async () => {
    await resetDatabase(t.prisma);
    await seedTestUsers(t.prisma);
    companyId = (await t.prisma.company.create({ data: { name: 'Acme GmbH' } })).id;
  });

  const job = async (n: number, userId = 1) => {
    const row = await t.prisma.job.create({
      data: { source: 'MANUAL', title: `Dev ${n}`, companyId, postedAt: new Date() },
    });
    await t.prisma.userJob.create({ data: { userId, jobId: row.id } });
    return row.id;
  };

  const add = async (jobId: string, name: string, email?: string, as = t.gql) => {
    const res = await as<{ addContact: { id: number; sameNameIds: number[] } }>(ADD, {
      input: { jobId, name, email, title: 'Recruiter', url: 'https://acme.de/team' },
    });
    expect(res.errors).toBeUndefined();
    return res.data!.addContact;
  };

  it('counts people per job without legal or not relevant ones', async () => {
    const one = await job(1);
    const two = await job(2);
    const anna = await add(one, 'Anna Schmidt');
    await add(one, 'Tom Weber');
    await add(two, 'Lena Braun');
    await t.prisma.contactJob.updateMany({
      where: { jobId: two },
      data: { roleKind: 'LEGAL' },
    });
    await t.gql(SET_STATE, { input: { contactId: anna.id, jobId: one, state: 'NOT_RELEVANT' } });

    const res = await t.gql<{ jobPeopleCounts: { jobId: string; count: number }[] }>(COUNTS);
    expect(res.data?.jobPeopleCounts).toEqual([{ jobId: one, count: 1 }]);
    // Off for the regular user: an empty list, not an error, so My Jobs still loads.
    expect((await t.asUser<{ jobPeopleCounts: unknown[] }>(COUNTS)).data?.jobPeopleCounts).toEqual(
      [],
    );
  });

  it('deletes one person, or blocks them so a new search never brings them back', async () => {
    const jobId = await job(1);
    const anna = await add(jobId, 'Anna Schmidt', 'anna@acme.de');
    const tom = await add(jobId, 'Tom Weber');

    expect((await t.gql(DELETE, { id: tom.id })).errors).toBeUndefined();
    expect((await t.gql(BLOCK, { id: anna.id })).errors).toBeUndefined();
    expect(await t.prisma.contact.count()).toBe(0);

    const summary = await t.gql<{ peopleSummary: unknown }>(SUMMARY);
    expect(summary.data?.peopleSummary).toEqual({ contacts: 0, jobs: 0, blocked: 2 });
    const again = await t.gql(ADD, {
      input: { jobId, name: 'Anna Schmidt', url: 'https://acme.de/team' },
    });
    expect(codeOf(again)).toBe('CONTACT_SUPPRESSED');
  });

  it('merges two people only when you say so, keeping all proof and jobs', async () => {
    const one = await job(1);
    const two = await job(2);
    const a = await add(one, 'Anna Schmidt', 'anna@acme.de');
    const b = await add(two, 'Anna Schmidt');
    expect(b.sameNameIds).toEqual([a.id]);

    expect((await t.gql(MERGE, { keep: a.id, merge: b.id })).errors).toBeUndefined();
    const kept = await t.prisma.contact.findUniqueOrThrow({
      where: { id: a.id },
      include: { jobs: true, evidence: true },
    });
    expect(kept.jobs.map((j) => j.jobId).sort()).toEqual([one, two].sort());
    expect(await t.prisma.contact.count()).toBe(1);

    const c = await add(two, 'Anna Schmidt', 'other@acme.de');
    expect(codeOf(await t.gql(MERGE, { keep: a.id, merge: c.id }))).toBe('CONTACT_MERGE_EMAILS');
  });

  it('deletes all your people but keeps your do-not-contact list', async () => {
    const jobId = await job(1);
    const anna = await add(jobId, 'Anna Schmidt');
    await add(jobId, 'Tom Weber');
    await t.gql(BLOCK, { id: anna.id });

    const res = await t.gql<{ deleteAllContacts: number }>(DELETE_ALL);
    expect(res.data?.deleteAllContacts).toBe(1);
    expect(await t.prisma.contactSuppression.count()).toBe(1);
  });

  it('lets you see, delete and block your people after People is switched off (H2)', async () => {
    const jobId = await job(1);
    const anna = await add(jobId, 'Anna Schmidt', 'anna@acme.de');
    const tom = await add(jobId, 'Tom Weber');
    await add(jobId, 'Lena Braun');
    await t.prisma.companyWebsite.create({
      data: { userId: 1, companyId, url: 'https://acme.de' },
    });
    expect((await t.gql(SWITCH_OFF)).errors).toBeUndefined();

    // Using the feature is refused...
    expect(codeOf(await t.gql(FIND, { jobId }))).toBe('PEOPLE_DISABLED');
    expect(codeOf(await t.gql(MERGE, { keep: anna.id, merge: tom.id }))).toBe('PEOPLE_DISABLED');
    // ...but every privacy action still works.
    const summary = await t.gql<{ peopleSummary: unknown }>(SUMMARY);
    expect(summary.data?.peopleSummary).toEqual({ contacts: 3, jobs: 1, blocked: 0 });
    expect((await t.gql(DELETE, { id: tom.id })).errors).toBeUndefined();
    expect((await t.gql(BLOCK, { id: anna.id })).errors).toBeUndefined();
    const all = await t.gql<{ deleteAllContacts: number }>(DELETE_ALL);
    expect(all.data?.deleteAllContacts).toBe(1);
    expect(await t.prisma.contact.count({ where: { userId: 1 } })).toBe(0);
    expect(await t.prisma.companyWebsite.count({ where: { userId: 1 } })).toBe(0);
    // The blocked entry is still People data, so the Settings card stays.
    const left = await t.gql<{ peopleSummary: { hasData: boolean } }>(HAS_DATA);
    expect(left.data?.peopleSummary.hasData).toBe(true);
  });

  it('says there is no People data for a user who never used it', async () => {
    const res = await t.asUser<{ peopleSummary: { hasData: boolean } }>(HAS_DATA);
    expect(res.errors).toBeUndefined();
    expect(res.data?.peopleSummary.hasData).toBe(false);
  });

  it('never touches another user’s people', async () => {
    const jobId = await job(1);
    const anna = await add(jobId, 'Anna Schmidt');
    await t.gql(ROLLOUT);
    const mine = await add(await job(2, 2), 'Tom Weber', undefined, t.asUser);

    expect(codeOf(await t.asUser(DELETE, { id: anna.id }))).toBe('CONTACT_NOT_FOUND');
    expect(codeOf(await t.asUser(BLOCK, { id: anna.id }))).toBe('CONTACT_NOT_FOUND');
    expect(codeOf(await t.asUser(MERGE, { keep: mine.id, merge: anna.id }))).toBe(
      'CONTACT_NOT_FOUND',
    );
    await t.asUser(DELETE_ALL);
    expect(await t.prisma.contact.count({ where: { userId: 1 } })).toBe(1);
  });

  it('the database itself refuses a job link to another user’s contact (L11)', async () => {
    const anna = await add(await job(1), 'Anna Schmidt');
    const theirJob = await job(2, 2);
    // Even code that forgets the user check cannot link user 2's job to user 1's contact.
    await expect(
      t.prisma.contactJob.create({
        data: { contactId: anna.id, jobId: theirJob, userId: 2, roleKind: 'RECRUITER' },
      }),
    ).rejects.toThrow();
    await expect(
      t.prisma.contactJob.updateMany({ where: { contactId: anna.id }, data: { userId: 2 } }),
    ).rejects.toThrow();
    // Deleting the contact still deletes its links.
    await t.prisma.contact.delete({ where: { id: anna.id } });
    expect(await t.prisma.contactJob.count()).toBe(0);
  });
});
