import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { MappedJob } from '../src/jobhunter/jobhunter.mapper';
import {
  JOB_CLEANUP_DONE,
  JOB_CLEANUP_SOON,
  JobCleanupService,
} from '../src/jobs/job-cleanup.service';
import { JobsService } from '../src/jobs/jobs.service';
import type { TestApp } from './helpers';
import { createTestApp, resetDatabase, seedTestUsers } from './helpers';

const CLEANUP = `query { jobCleanup { days skippedDays lastRunAt lastRemoved dueTonight waitsForWarning } }`;
const OVERVIEW = `query { adminOverview { jobsRemovedLastNight } }`;

const ADMIN = 1;
const USER = 2;
const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date('2026-12-10T03:00:00Z');

function posting(externalId: string): MappedJob {
  // A title of its own: one board's same company and title is saved once.
  return {
    company: { name: 'Acme', domain: null, logoUrl: null },
    job: {
      externalId,
      source: 'JOBHUNTER',
      title: `Frontend Engineer ${externalId}`,
      postedAt: new Date(),
    },
  };
}

describe('the nightly job clean-up', () => {
  let t: TestApp;
  let jobs: JobsService;
  let cleanup: JobCleanupService;

  beforeAll(async () => {
    t = await createTestApp();
    jobs = t.app.get(JobsService);
    cleanup = t.app.get(JobCleanupService);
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

  /** Puts jobs on a user's list as if they arrived `daysAgo` days before NOW. */
  /** `from` is NOW for runs given that time; Settings counts from the real clock. */
  async function listed(userId: number, ids: string[], daysAgo: number, from = NOW): Promise<void> {
    await jobs.upsertMany(ids.map(posting), userId);
    await t.prisma.userJob.updateMany({
      where: { userId, job: { externalId: { in: ids } } },
      data: { addedAt: new Date(from.getTime() - daysAgo * DAY) },
    });
  }

  const onList = (userId: number) => t.prisma.userJob.count({ where: { userId } });
  const bell = (userId: number, kind: string) =>
    t.prisma.notification.findMany({ where: { userId, kind } });

  it('warns first, waits two nights, then removes only untouched old jobs', async () => {
    await listed(USER, ['old-1', 'old-2', 'saved', 'queued', 'person', 'hidden'], 10);
    await listed(USER, ['new-1'], 2);
    await t.prisma.application.create({
      data: { userId: USER, jobId: await jobId('saved'), status: 'SAVED' },
    });
    await t.prisma.applyQueueItem.create({ data: { userId: USER, jobId: await jobId('queued') } });
    const contact = await t.prisma.contact.create({
      data: { userId: USER, name: 'Ann', nameKey: 'ann' },
    });
    await t.prisma.contactJob.create({
      data: {
        contactId: contact.id,
        jobId: await jobId('person'),
        userId: USER,
        roleKind: 'RECRUITER',
      },
    });
    // Hidden by you: follows the same days and goes too.
    await t.prisma.hiddenJob.create({ data: { userId: USER, jobId: await jobId('hidden') } });

    // Night 1: only a bell warning with the count.
    expect(await cleanup.cleanUser(USER, NOW)).toBe(0);
    expect(await onList(USER)).toBe(7);
    const soon = await bell(USER, JOB_CLEANUP_SOON);
    expect(soon).toHaveLength(1);
    expect((soon[0]?.data as { count: number }).count).toBe(3);

    // Night 2: still waiting, and no second warning.
    expect(await cleanup.cleanUser(USER, new Date(NOW.getTime() + DAY))).toBe(0);
    expect(await bell(USER, JOB_CLEANUP_SOON)).toHaveLength(1);

    // Night 3: the old untouched ones go, with a bell note; the rest stay.
    const night3 = new Date(NOW.getTime() + 2 * DAY);
    expect(await cleanup.cleanUser(USER, night3)).toBe(3);
    const left = await t.prisma.job.findMany({
      where: { listedFor: { some: { userId: USER } } },
      select: { externalId: true },
      orderBy: { externalId: 'asc' },
    });
    expect(left.map((job) => job.externalId)).toEqual(['new-1', 'person', 'queued', 'saved']);
    const done = await bell(USER, JOB_CLEANUP_DONE);
    expect(done).toHaveLength(1);
    expect((done[0]?.data as { count: number }).count).toBe(3);
    expect(await t.prisma.removedJob.count({ where: { userId: USER } })).toBe(3);

    // The same night again (at least-once delivery): nothing more, and the count is kept.
    expect(await cleanup.cleanUser(USER, new Date(night3.getTime() + 60_000))).toBe(0);
    const user = await t.prisma.user.findUniqueOrThrow({ where: { id: USER } });
    expect(user.jobCleanupLastCount).toBe(3);
    expect(await bell(USER, JOB_CLEANUP_DONE)).toHaveLength(1);
  });

  it('deletes old skipped jobs without a warning, and leaves Off alone', async () => {
    await t.prisma.user.update({ where: { id: USER }, data: { jobCleanupDays: null } });
    await listed(USER, ['skip-old', 'skip-new', 'untouched'], 100);
    await t.prisma.hiddenJob.create({
      data: {
        userId: USER,
        jobId: await jobId('skip-old'),
        reason: 'EXCLUDED_TITLE',
        hiddenAt: new Date(NOW.getTime() - 61 * DAY),
      },
    });
    await t.prisma.hiddenJob.create({
      data: {
        userId: USER,
        jobId: await jobId('skip-new'),
        reason: 'EXCLUDED_TITLE',
        hiddenAt: new Date(NOW.getTime() - 10 * DAY),
      },
    });

    expect(await cleanup.cleanUser(USER, NOW)).toBe(1);
    expect(await onList(USER)).toBe(2);
    expect(await bell(USER, JOB_CLEANUP_SOON)).toHaveLength(0);
    expect(await bell(USER, JOB_CLEANUP_DONE)).toHaveLength(1);
  });

  it('forgets deleted jobs after 90 days, and does nothing for a missing user', async () => {
    await t.prisma.removedJob.createMany({
      data: [
        { userId: USER, externalId: 'gone-old', removedAt: new Date(NOW.getTime() - 91 * DAY) },
        { userId: USER, externalId: 'gone-new', removedAt: new Date(NOW.getTime() - 5 * DAY) },
      ],
    });
    expect(await cleanup.cleanUser(USER, NOW)).toBe(0);
    const left = await t.prisma.removedJob.findMany({ select: { externalId: true } });
    expect(left).toEqual([{ externalId: 'gone-new' }]);
    expect(await cleanup.cleanUser(9999, NOW)).toBe(0);
  });

  it('the nightly task runs every user with a clean-up switched on', async () => {
    await t.prisma.user.update({
      where: { id: ADMIN },
      data: { jobCleanupDays: null, skippedCleanupDays: null },
    });
    await t.prisma.user.update({
      where: { id: USER },
      data: { jobCleanupWarnedAt: new Date(Date.now() - 3 * DAY) },
    });
    await jobs.upsertMany([posting('a-1')], ADMIN);
    await jobs.upsertMany([posting('u-1'), posting('u-2')], USER);
    await t.prisma.userJob.updateMany({ data: { addedAt: new Date(Date.now() - 30 * DAY) } });

    await cleanup.nightly();

    expect(await onList(USER)).toBe(0);
    expect(await onList(ADMIN)).toBe(1);
    const admin = await t.gql(OVERVIEW);
    expect(admin.data).toEqual({ adminOverview: { jobsRemovedLastNight: 2 } });
  });

  it('Settings shows what the next run would remove', async () => {
    await listed(USER, ['due-1', 'due-2'], 30, new Date());
    await listed(USER, ['fresh'], 0, new Date());
    const res = await t.asUser(CLEANUP);
    expect(res.data).toMatchObject({
      jobCleanup: { days: 7, skippedDays: 60, dueTonight: 2, waitsForWarning: true },
    });

    await t.prisma.user.update({
      where: { id: USER },
      data: { jobCleanupDays: null, skippedCleanupDays: null, jobCleanupWarnedAt: new Date() },
    });
    const off = await t.asUser(CLEANUP);
    expect(off.data).toMatchObject({ jobCleanup: { dueTonight: 0, waitsForWarning: false } });
  });
});
