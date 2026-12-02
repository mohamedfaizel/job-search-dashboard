import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { SchedulerService } from '../src/saved-searches/scheduler.service';
import { loadSearchResponse } from './fixtures/load';
import type { TestApp } from './helpers';
import { createTestApp, resetDatabase, seedTestUsers } from './helpers';

const JOBHUNTER_URL = 'https://jobhunter.test/v1';

const SET_SCHEDULE = /* GraphQL */ `
  mutation ($id: Int!, $input: ScheduleInput!) {
    setSavedSearchSchedule(id: $id, input: $input) {
      schedule
      runAt
      nextRunAt
      scheduleNote
    }
  }
`;

let jobHunterStatus = 200;
const server = setupServer(
  http.post(`${JOBHUNTER_URL}/jobs/search`, () =>
    jobHunterStatus === 200
      ? HttpResponse.json(loadSearchResponse())
      : new HttpResponse(null, { status: jobHunterStatus, statusText: 'Payment Required' }),
  ),
);

describe('scheduled imports', () => {
  let t: TestApp;
  let scheduler: SchedulerService;

  beforeAll(async () => {
    server.listen({ onUnhandledFrame: 'bypass' });
    t = await createTestApp({
      JOBHUNTER_API_URL: JOBHUNTER_URL,
      JOBHUNTER_API_TOKEN: 'jp_test',
      DAILY_CREDIT_CAP: '60',
    });
    scheduler = t.app.get(SchedulerService);
  });
  afterAll(async () => {
    await t.app.close();
    server.close();
  });
  beforeEach(async () => {
    jobHunterStatus = 200;
    await resetDatabase(t.prisma);
    await seedTestUsers(t.prisma);
  });

  /** A saved search (25 jobs × 1 page = up to 25 credits) that was due a minute ago. */
  async function dueSearch(name = 'Frontend') {
    return t.prisma.savedSearch.create({
      data: {
        userId: 1,
        name,
        titles: ['frontend'],
        schedule: 'DAILY',
        runAt: '07:00',
        nextRunAt: new Date(Date.now() - 60_000),
      },
    });
  }

  it('turns a schedule on with the next run time', async () => {
    const search = await t.prisma.savedSearch.create({
      data: { userId: 1, name: 'Frontend', titles: ['x'] },
    });

    const res = await t.gql<{ setSavedSearchSchedule: { nextRunAt: string } }>(SET_SCHEDULE, {
      id: search.id,
      input: { schedule: 'DAILY', runAt: '07:30' },
    });

    expect(res.data!.setSavedSearchSchedule).toMatchObject({ schedule: 'DAILY', runAt: '07:30' });
    const next = new Date(res.data!.setSavedSearchSchedule.nextRunAt);
    expect([next.getHours(), next.getMinutes()]).toEqual([7, 30]);
    expect(next.getTime()).toBeGreaterThan(Date.now());
  });

  it('turns a schedule off', async () => {
    const search = await dueSearch();
    const res = await t.gql(SET_SCHEDULE, { id: search.id, input: { schedule: 'OFF' } });
    expect(res.data).toMatchObject({
      setSavedSearchSchedule: { schedule: 'OFF', nextRunAt: null },
    });
  });

  it('rejects a time that is not HH:mm', async () => {
    const search = await dueSearch();
    const res = await t.gql(SET_SCHEDULE, {
      id: search.id,
      input: { schedule: 'DAILY', runAt: '7am' },
    });
    expect(res.errors?.[0]?.message).toMatch(/runAt must be a time like 07:30/);
  });

  it('runs due searches, marks the import as scheduled and books the next run', async () => {
    const search = await dueSearch();
    await t.prisma.savedSearch.create({
      data: {
        userId: 1,
        name: 'Not due',
        titles: ['backend'],
        schedule: 'DAILY',
        nextRunAt: new Date(Date.now() + 3_600_000),
      },
    });

    expect(await scheduler.runDue(new Date())).toBe(1);

    const runs = await t.prisma.syncRun.findMany();
    expect(runs).toEqual([expect.objectContaining({ savedSearchId: search.id, scheduled: true })]);
    const after = await t.prisma.savedSearch.findUniqueOrThrow({ where: { id: search.id } });
    expect(after.nextRunAt!.getTime()).toBeGreaterThan(Date.now());
    expect(after.scheduleNote).toMatch(/^Ran at .+: 3 new, 0 already saved\.$/);
  });

  it('runs a due search once when two schedulers (two processes) run at the same time', async () => {
    const search = await dueSearch();

    const ran = await Promise.all([scheduler.runDue(new Date()), scheduler.runDue(new Date())]);

    expect(ran[0] + ran[1]).toBe(1);
    expect(await t.prisma.syncRun.count({ where: { savedSearchId: search.id } })).toBe(1);
  });

  it('does not run a search whose schedule was changed after it was read', async () => {
    const search = await dueSearch();
    const later = new Date(Date.now() + 3_600_000);
    // Someone books it (or changes it) between the read and the booking.
    const real = t.prisma.savedSearch.findMany.bind(t.prisma.savedSearch);
    const readThenBook = async (args: unknown) => {
      const rows = await real(args as never);
      await t.prisma.savedSearch.update({ where: { id: search.id }, data: { nextRunAt: later } });
      return rows;
    };
    const spy = vi
      .spyOn(t.prisma.savedSearch, 'findMany')
      .mockImplementationOnce(readThenBook as never);
    try {
      expect(await scheduler.runDue(new Date())).toBe(0);
    } finally {
      spy.mockRestore();
    }
    expect(await t.prisma.syncRun.count()).toBe(0);
    const after = await t.prisma.savedSearch.findUniqueOrThrow({ where: { id: search.id } });
    expect(after.nextRunAt).toEqual(later);
  });

  it('skips a run that could go over the daily credit cap', async () => {
    // 3 credits used today; a search that may cost up to 25 × 3 = 75 would pass the cap of 60.
    await t.gql(`mutation { syncJobs(input: { titles: ["backend"] }) { fetched } }`);
    const search = await dueSearch();
    await t.prisma.savedSearch.update({ where: { id: search.id }, data: { maxPages: 3 } });

    expect(await scheduler.runDue(new Date())).toBe(0);

    const after = await t.prisma.savedSearch.findUniqueOrThrow({ where: { id: search.id } });
    expect(after.scheduleNote).toMatch(
      /^Skipped at .+: it can use up to 75 credits and 3 of today's 60 are used\.$/,
    );
    expect(after.nextRunAt!.getTime()).toBeGreaterThan(Date.now());
    expect(await t.prisma.syncRun.count({ where: { scheduled: true } })).toBe(0);
  });

  it('notes a failed run and still books the next one', async () => {
    jobHunterStatus = 402;
    const search = await dueSearch();

    expect(await scheduler.runDue(new Date())).toBe(0);

    const after = await t.prisma.savedSearch.findUniqueOrThrow({ where: { id: search.id } });
    expect(after.scheduleNote).toMatch(
      /^Failed at .+: Your JobHunter account has no credits left \(402\)/,
    );
    expect(after.nextRunAt!.getTime()).toBeGreaterThan(Date.now());
  });

  describe('new matching jobs', () => {
    const RESUME =
      'Frontend Softwareentwickler. React, TypeScript, Angular, Vue, Cloud Platform, Self-Service, Benutzeroberflächen, Fullstack, Node.js, KI.';
    const NOTIFICATIONS = /* GraphQL */ `
      query {
        notifications {
          unread
          items {
            kind
            searchName
            count
            fitMin
            readAt
            jobs {
              id
              title
              company
              fit
            }
          }
        }
      }
    `;

    beforeEach(async () => {});

    it('tells the search’s owner about the new jobs that fit them, best first, and nobody else', async () => {
      // The admin owns the search, so the jobs go on the admin's list only.
      await t.prisma.profile.create({
        data: { userId: 1, resumeText: RESUME, skills: ['React'], matchFitMin: 1 },
      });
      // The user would like these jobs too, but they are not on the user's list.
      await t.prisma.profile.create({
        data: { userId: 2, resumeText: RESUME, skills: ['React'], matchFitMin: 1 },
      });
      await dueSearch('Frontend Hamburg');

      expect(await scheduler.runDue(new Date())).toBe(1);

      const res = await t.gql<{
        notifications: {
          unread: number;
          items: { count: number; jobs: { fit: number }[] }[];
        };
      }>(NOTIFICATIONS);
      expect(res.data!.notifications.unread).toBe(1);
      const [notice] = res.data!.notifications.items;
      expect(notice).toMatchObject({
        kind: 'NEW_MATCHES',
        searchName: 'Frontend Hamburg',
        fitMin: 1,
        readAt: null,
      });
      expect(notice!.count).toBeGreaterThan(0);
      expect(notice!.jobs.length).toBe(Math.min(notice!.count, 3));
      const fits = notice!.jobs.map((job) => job.fit);
      expect(fits).toEqual([...fits].sort((a, b) => b - a));
      expect(await t.prisma.notification.count({ where: { userId: 2 } })).toBe(0);
    });

    it('stays quiet when you turned it off', async () => {
      await t.prisma.profile.create({
        data: { userId: 1, resumeText: RESUME, notifyNewMatches: false, matchFitMin: 1 },
      });
      await dueSearch();

      expect(await scheduler.runDue(new Date())).toBe(1);

      expect(await t.prisma.notification.count()).toBe(0);
    });

    it('stays quiet when no new job reaches your Fit %', async () => {
      await t.prisma.profile.create({ data: { userId: 1, resumeText: 'Gardener. Roses.' } });
      await dueSearch();

      expect(await scheduler.runDue(new Date())).toBe(1);

      expect(await t.prisma.notification.count()).toBe(0);
    });

    it('marks your notifications read, and only yours', async () => {
      await t.prisma.notification.createMany({
        data: [
          { userId: 2, kind: 'NEW_MATCHES', data: { searchName: 'A', count: 1, jobs: [] } },
          { userId: 1, kind: 'NEW_MATCHES', data: { searchName: 'B', count: 1, jobs: [] } },
        ],
      });

      const res = await t.asUser(`mutation { markNotificationsRead }`);

      expect(res.data).toEqual({ markNotificationsRead: 1 });
      const after = await t.asUser<{ notifications: { unread: number } }>(NOTIFICATIONS);
      expect(after.data!.notifications.unread).toBe(0);
      expect(await t.prisma.notification.count({ where: { readAt: null } })).toBe(1);
    });

    it('needs you to be logged in', async () => {
      const res = await t.anonymous(NOTIFICATIONS);
      expect(res.errors?.[0]?.message).toMatch(/log in/i);
    });
  });

  it("reports today's credits against the cap", async () => {
    await t.gql(`mutation { syncJobs(input: { titles: ["backend"] }) { fetched } }`);
    const res = await t.gql(`query { importBudget { used cap } }`);
    expect(res.data).toEqual({ importBudget: { used: 3, cap: 60 } });
  });
});
