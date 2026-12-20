import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { TestApp } from './helpers';
import { createTestApp, resetDatabase, seedTestUsers, listAllJobsFor } from './helpers';

const CREATE_JOB = `mutation ($input: CreateJobInput!) { createJob(input: $input) { id } }`;
const PAGE = `query ($filter: JobFilterInput) { jobsPage(filter: $filter) { total items { title } } }`;
const HIDE = `mutation ($id: ID!) { hideJob(id: $id) }`;
const UNHIDE = `mutation ($id: ID!) { unhideJob(id: $id) }`;
const COUNT = `query { hiddenJobCount }`;

interface Page {
  jobsPage: { total: number; items: { title: string }[] };
}

describe('hidden jobs', () => {
  let t: TestApp;
  let ids: Record<string, string>;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.app.close();
  });
  beforeEach(async () => {
    await resetDatabase(t.prisma);
    // Hidden jobs belong to real users, so the minted sessions need matching rows.
    await seedTestUsers(t.prisma);
    ids = {};
    for (const title of ['Frontend Engineer', 'Backend Engineer', 'Data Analyst']) {
      const res = await t.gql<{ createJob: { id: string } }>(CREATE_JOB, {
        input: { title, companyName: 'Acme' },
      });
      ids[title] = res.data!.createJob.id;
    }
    await listAllJobsFor(t.prisma, 2);
  });

  const titles = async (as: TestApp['gql'], filter?: Record<string, unknown>) => {
    const res = await as<Page>(PAGE, { filter });
    return res.data!.jobsPage.items.map((job) => job.title).sort();
  };

  it('leaves hidden jobs out of your table and lists them on their own', async () => {
    const res = await t.asUser(HIDE, { id: ids['Data Analyst'] });
    expect(res.data).toEqual({ hideJob: true });

    expect(await titles(t.asUser)).toEqual(['Backend Engineer', 'Frontend Engineer']);
    expect(await titles(t.asUser, { hidden: true })).toEqual(['Data Analyst']);
    const page = await t.asUser<Page>(PAGE, {});
    expect(page.data!.jobsPage.total).toBe(2);
    expect((await t.asUser(COUNT)).data).toEqual({ hiddenJobCount: 1 });
  });

  it('takes a hidden job out of your Apply queue', async () => {
    const jobId = ids['Data Analyst']!;
    await t.prisma.applyQueueItem.createMany({
      data: [
        { userId: 2, jobId },
        { userId: 2, jobId: ids['Backend Engineer']! },
        { userId: 1, jobId },
      ],
    });
    await t.asUser(HIDE, { id: jobId });

    const mine = await t.prisma.applyQueueItem.findMany({ where: { userId: 2 } });
    expect(mine.map((item) => item.jobId)).toEqual([ids['Backend Engineer']]);
    // Someone else's queue is theirs.
    expect(await t.prisma.applyQueueItem.count({ where: { userId: 1 } })).toBe(1);
  });

  it('only hides the job for the user who hid it', async () => {
    await t.asUser(HIDE, { id: ids['Data Analyst'] });

    expect(await titles(t.gql)).toHaveLength(3);
    expect((await t.gql(COUNT)).data).toEqual({ hiddenJobCount: 0 });
  });

  it('combines with the other filters', async () => {
    await t.asUser(HIDE, { id: ids['Frontend Engineer'] });

    expect(await titles(t.asUser, { search: 'engineer' })).toEqual(['Backend Engineer']);
    expect(await titles(t.asUser, { search: 'engineer', hidden: true })).toEqual([
      'Frontend Engineer',
    ]);
  });

  it('brings a job back, and hiding or unhiding twice is harmless', async () => {
    await t.asUser(HIDE, { id: ids['Data Analyst'] });
    await t.asUser(HIDE, { id: ids['Data Analyst'] });
    expect((await t.asUser(COUNT)).data).toEqual({ hiddenJobCount: 1 });

    await t.asUser(UNHIDE, { id: ids['Data Analyst'] });
    const again = await t.asUser(UNHIDE, { id: ids['Data Analyst'] });

    expect(again.data).toEqual({ unhideJob: true });
    expect(await titles(t.asUser)).toHaveLength(3);
    expect((await t.asUser(COUNT)).data).toEqual({ hiddenJobCount: 0 });
  });

  it('keeps jobs your rules skipped in their own Skipped list, with the reason', async () => {
    await t.asUser(HIDE, { id: ids['Data Analyst'] });
    await t.asUser(HIDE, { id: ids['Backend Engineer'] });
    // A rule hid this one (the alert import does this): it has a reason.
    await t.prisma.hiddenJob.updateMany({
      where: { jobId: ids['Data Analyst']! },
      data: { reason: 'EXCLUDED_TITLE' },
    });

    expect(await titles(t.asUser)).toEqual(['Frontend Engineer']);
    expect(await titles(t.asUser, { hidden: true })).toEqual(['Backend Engineer']);
    expect(await titles(t.asUser, { skipped: true })).toEqual(['Data Analyst']);
    expect((await t.asUser(COUNT)).data).toEqual({ hiddenJobCount: 1 });

    const res = await t.asUser<{ jobsPage: { items: { skipReason: string | null }[] } }>(
      `query ($filter: JobFilterInput) { jobsPage(filter: $filter) { items { skipReason } } }`,
      { filter: { skipped: true } },
    );
    expect(res.data!.jobsPage.items).toEqual([{ skipReason: 'EXCLUDED_TITLE' }]);

    // Bring back: the job is on your list again, with no reason.
    await t.asUser(UNHIDE, { id: ids['Data Analyst'] });
    expect(await titles(t.asUser, { skipped: true })).toEqual([]);
    expect(await titles(t.asUser)).toEqual(['Data Analyst', 'Frontend Engineer']);
  });

  it('says when the job does not exist, and needs a login', async () => {
    const missing = await t.asUser(HIDE, { id: 'nope' });
    expect(missing.errors?.[0]?.message).toBe('Job nope not found');

    const anonymous = await t.anonymous(HIDE, { id: ids['Data Analyst'] });
    expect(anonymous.errors?.[0]?.message).toBe('Please log in');
  });
});
