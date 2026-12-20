import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FetchedPage } from '../src/liveness/judge';
import { LivenessService } from '../src/liveness/liveness.service';
import { PageFetcher } from '../src/liveness/page-fetcher';
import { UnsafeUrlError } from '../src/liveness/safe-fetch';
import { SettingsService } from '../src/settings/settings.service';
import type { TestApp } from './helpers';
import { createTestApp, resetDatabase, seedTestUsers } from './helpers';

const CHECK = /* GraphQL */ `
  mutation ($id: ID!) {
    checkJobStillOpen(id: $id) {
      id
      postingStatus
      lastCheck
      checkReason
      checkedAt
    }
  }
`;

const OPEN_PAGE = `<html><body><h1>Frontend developer</h1>${'<p>Join our team and build things. </p>'.repeat(20)}</body></html>`;

describe('still-open check', () => {
  let t: TestApp;
  let liveness: LivenessService;
  /** What the fake job sites answer, by link. */
  let pages: Record<string, Partial<FetchedPage>>;

  beforeAll(async () => {
    t = await createTestApp();
    liveness = t.app.get(LivenessService);
    vi.spyOn(t.app.get(PageFetcher), 'get').mockImplementation((url: string) => {
      const answer = pages[url];
      if (url.includes('/slow')) {
        return Promise.reject(Object.assign(new Error('timed out'), { name: 'TimeoutError' }));
      }
      if (url.includes('/local')) return Promise.reject(new UnsafeUrlError('local'));
      if (!answer) return Promise.reject(new Error('unreachable'));
      return Promise.resolve({ status: 200, url, finalUrl: url, body: OPEN_PAGE, ...answer });
    });
  });
  afterAll(async () => {
    await t.app.close();
  });
  beforeEach(async () => {
    pages = {};
    await resetDatabase(t.prisma);
    await seedTestUsers(t.prisma);
  });

  async function job(url: string | null, postedAt = new Date('2026-10-30')) {
    return t.prisma.job.create({
      data: {
        title: 'Frontend developer',
        source: 'MANUAL',
        url,
        postedAt,
        company: { connectOrCreate: { where: { name: 'Acme' }, create: { name: 'Acme' } } },
        listedFor: { create: [{ userId: 1 }, { userId: 2 }] },
      },
    });
  }

  it('marks a job whose page is gone as expired', async () => {
    const { id } = await job('https://jobs.example.com/1');
    pages['https://jobs.example.com/1'] = { status: 404 };

    const res = await t.asUser<{ checkJobStillOpen: Record<string, unknown> }>(CHECK, { id });

    expect(res.errors).toBeUndefined();
    expect(res.data?.checkJobStillOpen).toMatchObject({
      postingStatus: 'expired',
      lastCheck: 'CLOSED',
      checkReason: 'NOT_FOUND',
    });
    expect((await t.prisma.job.findUniqueOrThrow({ where: { id } })).expiredAt).not.toBeNull();
  });

  it('keeps an open job active, and leaves the status alone when unsure', async () => {
    const open = await job('https://jobs.example.com/open');
    pages['https://jobs.example.com/open'] = {};
    const blocked = await job('https://jobs.example.com/blocked');
    pages['https://jobs.example.com/blocked'] = { status: 403 };

    const a = await t.gql<{ checkJobStillOpen: Record<string, unknown> }>(CHECK, { id: open.id });
    const b = await t.gql<{ checkJobStillOpen: Record<string, unknown> }>(CHECK, {
      id: blocked.id,
    });

    expect(a.data?.checkJobStillOpen).toMatchObject({ postingStatus: 'active', lastCheck: 'OPEN' });
    expect(b.data?.checkJobStillOpen).toMatchObject({
      postingStatus: 'active',
      lastCheck: 'UNKNOWN',
      checkReason: 'BLOCKED',
    });
  });

  it('says NO_LINK for a job without a link', async () => {
    const { id } = await job(null);
    const res = await t.gql<{ checkJobStillOpen: Record<string, unknown> }>(CHECK, { id });
    expect(res.data?.checkJobStillOpen).toMatchObject({
      lastCheck: 'UNKNOWN',
      checkReason: 'NO_LINK',
    });
  });

  it('reopens a job that turns out to be open again', async () => {
    const { id } = await job('https://jobs.example.com/back');
    pages['https://jobs.example.com/back'] = { status: 404 };
    await liveness.check(id, new Date('2026-11-01T10:00:00Z'));
    pages['https://jobs.example.com/back'] = {};
    await liveness.check(id, new Date('2026-11-02T10:00:00Z'));

    const row = await t.prisma.job.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({ postingStatus: 'active', lastCheck: 'OPEN', expiredAt: null });
  });

  it('nightly: checks saved jobs first and skips expired or recently checked ones', async () => {
    const now = new Date('2026-11-03T03:00:00Z');
    const saved = await job('https://jobs.example.com/saved', new Date('2026-09-01'));
    await t.prisma.application.create({ data: { userId: 2, jobId: saved.id, status: 'SAVED' } });
    const newest = await job('https://jobs.example.com/newest', new Date('2026-11-02'));
    const older = await job('https://jobs.example.com/older', new Date('2026-10-01'));
    const recent = await job('https://jobs.example.com/recent');
    await t.prisma.job.update({
      where: { id: recent.id },
      data: { checkedAt: new Date('2026-11-03T01:00:00Z') },
    });
    const expired = await job('https://jobs.example.com/expired');
    await t.prisma.job.update({ where: { id: expired.id }, data: { postingStatus: 'expired' } });
    pages['https://jobs.example.com/saved'] = { status: 410 };
    pages['https://jobs.example.com/newest'] = {};

    // Room for two: the saved job comes first even though it is the oldest, then the newest.
    const counts = await liveness.checkDue(now, 2, 0);

    expect(counts).toEqual({ checked: 2, closed: 1, unknown: 0 });
    const rows = await t.prisma.job.findMany({
      select: { id: true, checkedAt: true, postingStatus: true },
    });
    const byId = new Map(rows.map((row) => [row.id, row]));
    expect(byId.get(saved.id)?.postingStatus).toBe('expired');
    expect(byId.get(newest.id)?.checkedAt).toEqual(now);
    expect(byId.get(older.id)?.checkedAt).toBeNull();
    expect(byId.get(expired.id)?.checkedAt).toBeNull();
  });

  it('turns network trouble into an unclear answer, never Expired', async () => {
    expect(await liveness.open('https://jobs.example.com/slow')).toEqual({
      result: 'UNKNOWN',
      reason: 'TIMEOUT',
    });
    expect(await liveness.open('http://jobs.example.com/local')).toEqual({
      result: 'UNKNOWN',
      reason: 'NO_LINK',
    });
    expect(await liveness.open('https://jobs.example.com/down')).toEqual({
      result: 'UNKNOWN',
      reason: 'UNREACHABLE',
    });
  });

  it('answers from memory when the job was checked a few minutes ago', async () => {
    const { id } = await job('https://jobs.example.com/again');
    pages['https://jobs.example.com/again'] = { status: 404 };
    await liveness.check(id, new Date('2026-11-03T10:00:00Z'));
    pages['https://jobs.example.com/again'] = {};

    const verdict = await liveness.check(id, new Date('2026-11-03T10:05:00Z'));

    expect(verdict).toEqual({ result: 'CLOSED', reason: 'NOT_FOUND' });
  });

  it('nightly does nothing when switched off', async () => {
    const spy = vi.spyOn(liveness, 'checkDue');
    await liveness.nightly();
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('nightly runs the check when switched on', async () => {
    process.env['STILL_OPEN_CHECK_ENABLED'] = 'true';
    const spy = vi
      .spyOn(liveness, 'checkDue')
      .mockResolvedValue({ checked: 1, closed: 0, unknown: 0 });
    try {
      await liveness.nightly();
      expect(spy).toHaveBeenCalledOnce();
    } finally {
      spy.mockRestore();
      process.env['STILL_OPEN_CHECK_ENABLED'] = 'false';
    }
  });

  it('takes a closed job out of every Apply queue, with one bell note each', async () => {
    const { id } = await job('https://jobs.example.com/q');
    await t.prisma.applyQueueItem.createMany({
      data: [
        { userId: 1, jobId: id },
        { userId: 2, jobId: id },
      ],
    });
    pages['https://jobs.example.com/q'] = { status: 404 };

    await liveness.check(id, new Date('2026-11-03T10:00:00Z'));
    // Repeating it (a retried background job) adds nothing.
    await liveness.leaveQueues([id]);

    expect(await t.prisma.applyQueueItem.count()).toBe(0);
    const notes = await t.prisma.notification.findMany({ where: { kind: 'QUEUE_CLOSED' } });
    expect(notes.map((n) => n.userId).sort()).toEqual([1, 2]);
    expect(notes[0]?.data).toMatchObject({ count: 1, jobs: [{ id, title: 'Frontend developer' }] });
  });

  it('before kits: checks old jobs, keeps unclear ones, and skips the gone ones', async () => {
    const now = new Date('2026-11-03T10:00:00Z');
    const gone = await job('https://jobs.example.com/gone');
    const blocked = await job('https://jobs.example.com/blocked');
    const fresh = await job('https://jobs.example.com/fresh');
    const expired = await job('https://jobs.example.com/expired');
    const noLink = await job(null);
    await t.prisma.job.update({
      where: { id: fresh.id },
      data: { checkedAt: new Date('2026-11-03T08:00:00Z'), lastCheck: 'OPEN' },
    });
    await t.prisma.job.update({ where: { id: expired.id }, data: { postingStatus: 'expired' } });
    await t.prisma.applyQueueItem.create({ data: { userId: 1, jobId: expired.id } });
    pages['https://jobs.example.com/gone'] = { status: 404 };
    pages['https://jobs.example.com/blocked'] = { status: 403 };
    const on = vi.spyOn(t.app.get(SettingsService), 'stillOpenOn').mockResolvedValue(true);
    const get = vi.spyOn(t.app.get(PageFetcher), 'get');
    get.mockClear();
    try {
      const closed = await liveness.closedAmong(
        [gone.id, blocked.id, fresh.id, expired.id, noLink.id],
        now,
      );
      expect([...closed].sort()).toEqual([gone.id, expired.id].sort());
      // Checked 2 hours ago: not opened again. Already expired or no link: not opened at all.
      expect(get.mock.calls.map(([url]) => url).sort()).toEqual([
        'https://jobs.example.com/blocked',
        'https://jobs.example.com/gone',
      ]);
      // A job that was already gone also leaves the queue.
      expect(await t.prisma.applyQueueItem.count()).toBe(0);
    } finally {
      on.mockRestore();
    }
  });

  it('before kits with the check switched off: only jobs already known to be gone', async () => {
    const open = await job('https://jobs.example.com/x');
    const expired = await job('https://jobs.example.com/y');
    await t.prisma.job.update({ where: { id: expired.id }, data: { postingStatus: 'closed' } });
    const get = vi.spyOn(t.app.get(PageFetcher), 'get');
    get.mockClear();
    expect([...(await liveness.closedAmong([open.id, expired.id]))]).toEqual([expired.id]);
    expect(get).not.toHaveBeenCalled();
    expect(await liveness.closedAmong([])).toEqual(new Set());
  });
});
