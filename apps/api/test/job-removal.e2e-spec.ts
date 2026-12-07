import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AlertJobsService } from '../src/alert-jobs/alert-jobs.service';
import type { MappedJob } from '../src/jobhunter/jobhunter.mapper';
import { JobsService } from '../src/jobs/jobs.service';
import type { TestApp } from './helpers';
import { createTestApp, resetDatabase, seedTestUsers } from './helpers';

const DELETE = `mutation ($ids: [ID!]!) { deleteJobs(ids: $ids) }`;
const IMPACT = `query ($ids: [ID!]!) {
  jobDeleteImpact(ids: $ids) { jobs untouched tracked kits contacts messages }
}`;
const CLEANUP = `query { jobCleanup { days skippedDays lastRunAt lastRemoved } }`;
const SET_CLEANUP = `mutation ($input: JobCleanupInput!) {
  setJobCleanup(input: $input) { days skippedDays }
}`;

const ADMIN = 1;
const USER = 2;
const DAY = 24 * 60 * 60 * 1000;

function posting(externalId: string, title = 'Frontend Engineer'): MappedJob {
  return {
    company: { name: 'Acme', domain: null, logoUrl: null },
    job: { externalId, source: 'JOBHUNTER', title, postedAt: new Date('2026-11-01') },
  };
}

describe('deleting jobs and the clean-up settings', () => {
  let t: TestApp;
  let jobs: JobsService;

  beforeAll(async () => {
    t = await createTestApp();
    jobs = t.app.get(JobsService);
  });
  afterAll(async () => {
    await t.app.close();
  });
  beforeEach(async () => {
    await resetDatabase(t.prisma);
    await seedTestUsers(t.prisma);
  });

  const jobId = async (externalId: string) =>
    (await t.prisma.job.findUniqueOrThrow({ where: { externalId } })).id;

  it("deletes your data for a job, keeps another user's, and keeps the shared ad", async () => {
    await jobs.upsertMany([posting('jh-1')], USER);
    await jobs.upsertMany([posting('jh-1')], ADMIN);
    const id = await jobId('jh-1');
    for (const userId of [ADMIN, USER]) {
      await t.prisma.application.create({ data: { userId, jobId: id, status: 'APPLIED' } });
      await t.prisma.jobFit.create({ data: { userId, jobId: id, score: 80 } });
      await t.prisma.jobResume.create({ data: { userId, jobId: id, text: 'kit' } });
    }
    const contact = await t.prisma.contact.create({
      data: { userId: USER, name: 'Ann', nameKey: 'ann' },
    });
    await t.prisma.contactJob.create({
      data: { contactId: contact.id, jobId: id, userId: USER, roleKind: 'RECRUITER' },
    });
    await t.prisma.contactEvidence.create({
      data: {
        contactId: contact.id,
        jobId: id,
        source: 'JOB_AD',
        url: 'https://a.example',
        quote: 'Ann',
        quoteHash: 'h',
      },
    });

    const impact = await t.asUser(IMPACT, { ids: [id] });
    expect(impact.data).toEqual({
      jobDeleteImpact: { jobs: 1, untouched: 0, tracked: 1, kits: 1, contacts: 1, messages: 0 },
    });

    const res = await t.asUser(DELETE, { ids: [id] });
    expect(res.data).toEqual({ deleteJobs: 1 });

    const mine = { userId: USER, jobId: id };
    expect(await t.prisma.userJob.count({ where: mine })).toBe(0);
    expect(await t.prisma.application.count({ where: mine })).toBe(0);
    expect(await t.prisma.jobFit.count({ where: mine })).toBe(0);
    expect(await t.prisma.jobResume.count({ where: mine })).toBe(0);
    expect(await t.prisma.contactJob.count({ where: mine })).toBe(0);
    // The person stays in People; only the link to this job goes.
    expect(await t.prisma.contact.count({ where: { id: contact.id } })).toBe(1);
    expect((await t.prisma.contactEvidence.findFirstOrThrow()).jobId).toBeNull();
    // The admin still has the job and everything they did with it.
    const theirs = { userId: ADMIN, jobId: id };
    expect(await t.prisma.userJob.count({ where: theirs })).toBe(1);
    expect(await t.prisma.application.count({ where: theirs })).toBe(1);
    expect(await t.prisma.jobResume.count({ where: theirs })).toBe(1);
    expect(await t.prisma.job.count({ where: { id } })).toBe(1);
  });

  it("removes the shared ad when nobody has it, and a search doesn't bring it back", async () => {
    await jobs.upsertMany([posting('jh-2'), posting('jh-3', 'Backend Engineer')], USER);
    const id = await jobId('jh-2');

    expect((await t.asUser(DELETE, { ids: [id] })).data).toEqual({ deleteJobs: 1 });
    expect(await t.prisma.job.count({ where: { id } })).toBe(0);
    expect(await t.prisma.removedJob.count({ where: { userId: USER, externalId: 'jh-2' } })).toBe(
      1,
    );

    // The next search finds it again: not saved or counted for you.
    expect(
      await jobs.upsertMany([posting('jh-2'), posting('jh-3', 'Backend Engineer')], USER),
    ).toEqual({ created: 0, updated: 1, merged: 0 });
    expect(await t.prisma.job.count({ where: { externalId: 'jh-2' } })).toBe(0);

    // Someone else imports it: it is saved for them, and listing it for you still skips it.
    await jobs.upsertMany([posting('jh-2')], ADMIN);
    const again = await jobId('jh-2');
    await jobs.list(USER, [again]);
    expect(await t.prisma.userJob.count({ where: { userId: USER, jobId: again } })).toBe(0);
    expect(await t.prisma.userJob.count({ where: { userId: ADMIN, jobId: again } })).toBe(1);
  });

  it('forgets a deleted job after 90 days', async () => {
    await t.prisma.removedJob.create({
      data: { userId: USER, externalId: 'jh-old', removedAt: new Date(Date.now() - 91 * DAY) },
    });
    expect(await jobs.upsertMany([posting('jh-old')], USER)).toEqual({
      created: 1,
      updated: 0,
      merged: 0,
    });

    // The next delete clears the old entry.
    await t.asUser(DELETE, { ids: [await jobId('jh-old')] });
    const left = await t.prisma.removedJob.findMany({ where: { userId: USER } });
    expect(left.map((row) => row.removedAt > new Date(Date.now() - DAY))).toEqual([true]);
  });

  it('deletes a job you added by hand without remembering it', async () => {
    const made = await t.asUser<{ createJob: { id: string } }>(
      `mutation ($input: CreateJobInput!) { createJob(input: $input) { id } }`,
      { input: { title: 'Hand job', companyName: 'Acme' } },
    );
    const id = made.data!.createJob.id;

    expect((await t.asUser(DELETE, { ids: [id] })).data).toEqual({ deleteJobs: 1 });
    expect(await t.prisma.job.count({ where: { id } })).toBe(0);
    expect(await t.prisma.removedJob.count()).toBe(0);
  });

  it("does nothing to jobs that aren't on your list, and is safe to repeat", async () => {
    await jobs.upsertMany([posting('jh-4')], ADMIN);
    const id = await jobId('jh-4');

    expect((await t.asUser(DELETE, { ids: [id] })).data).toEqual({ deleteJobs: 0 });
    expect((await t.asUser(DELETE, { ids: [] })).data).toEqual({ deleteJobs: 0 });
    expect(await t.prisma.userJob.count({ where: { jobId: id } })).toBe(1);

    expect((await t.gql(DELETE, { ids: [id] })).data).toEqual({ deleteJobs: 1 });
    expect((await t.gql(DELETE, { ids: [id] })).data).toEqual({ deleteJobs: 0 });
  });

  it('refuses more than 500 jobs at once', async () => {
    const ids = Array.from({ length: 501 }, (_, i) => `x${i}`);
    for (const query of [DELETE, IMPACT]) {
      const res = await t.asUser(query, { ids });
      expect(res.errors?.[0]?.extensions?.['apiCode']).toBe('DELETE_TOO_MANY');
    }
  });

  it('counts untouched jobs: no status, queue, contact, and not added by you', async () => {
    await jobs.upsertMany([posting('jh-5'), posting('jh-6', 'Backend Engineer')], USER);
    const [a, b] = [await jobId('jh-5'), await jobId('jh-6')];
    await t.prisma.applyQueueItem.create({ data: { userId: USER, jobId: b } });
    // A Fit score alone doesn't make a job "touched".
    await t.prisma.jobFit.create({ data: { userId: USER, jobId: a, score: 50 } });

    const res = await t.asUser(IMPACT, { ids: [a, b, 'not-mine'] });
    expect(res.data).toEqual({
      jobDeleteImpact: { jobs: 2, untouched: 1, tracked: 0, kits: 0, contacts: 0, messages: 0 },
    });
  });

  it('keeps the clean-up settings: 7 and 60 days at first, Off and never allowed', async () => {
    expect((await t.asUser(CLEANUP)).data).toEqual({
      jobCleanup: { days: 7, skippedDays: 60, lastRunAt: null, lastRemoved: null },
    });

    const set = await t.asUser(SET_CLEANUP, { input: { days: 14, skippedDays: null } });
    expect(set.data).toEqual({ setJobCleanup: { days: 14, skippedDays: null } });
    const off = await t.asUser(SET_CLEANUP, { input: { days: null, skippedDays: 90 } });
    expect(off.data).toEqual({ setJobCleanup: { days: null, skippedDays: 90 } });
    // The admin's own settings didn't change.
    expect((await t.gql(CLEANUP)).data).toMatchObject({ jobCleanup: { days: 7, skippedDays: 60 } });

    for (const input of [{ days: 5 }, { skippedDays: 7 }]) {
      const bad = await t.asUser(SET_CLEANUP, { input });
      expect(bad.errors?.[0]?.extensions?.['apiCode']).toBe('CLEANUP_DAYS');
    }
  });

  describe('skipped jobs', () => {
    const skip = async (externalId: string, daysAgo: number) => {
      await jobs.upsertMany([posting(externalId, externalId)], USER);
      const id = await jobId(externalId);
      await t.prisma.hiddenJob.create({
        data: {
          userId: USER,
          jobId: id,
          reason: 'EXCLUDED_TITLE',
          hiddenAt: new Date(Date.now() - daysAgo * DAY),
        },
      });
      return id;
    };
    const listed = (id: string) => t.prisma.userJob.count({ where: { userId: USER, jobId: id } });

    it('deletes skipped jobs after your days (60 at first), and they stay away', async () => {
      const old = await skip('old', 70);
      const young = await skip('young', 40);
      const acted = await skip('acted', 70);
      await t.prisma.application.create({
        data: { userId: USER, jobId: acted, status: 'SAVED' },
      });

      await t.app.get(AlertJobsService).runUser(USER);

      expect(await listed(old)).toBe(0);
      expect(await t.prisma.removedJob.count({ where: { externalId: 'old' } })).toBe(1);
      expect(await listed(young)).toBe(1);
      // You saved it after it was skipped: it stays.
      expect(await listed(acted)).toBe(1);

      await t.prisma.user.update({ where: { id: USER }, data: { skippedCleanupDays: 30 } });
      await t.app.get(AlertJobsService).runUser(USER);
      expect(await listed(young)).toBe(0);
    });

    it('keeps skipped jobs when you chose never', async () => {
      const old = await skip('kept', 400);
      await t.prisma.user.update({ where: { id: USER }, data: { skippedCleanupDays: null } });

      await t.app.get(AlertJobsService).runUser(USER);

      expect(await listed(old)).toBe(1);
    });
  });
});
