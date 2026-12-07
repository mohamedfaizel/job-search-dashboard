import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { HeartbeatService } from '../src/queue/heartbeat.service';
import { RM_LANE } from '../src/resume-matcher/rm-background';
import type { TestApp } from './helpers';
import { createTestApp, resetDatabase, seedTestUsers } from './helpers';

const QUEUES = `query { adminQueues {
  driver redisOk redisMemory lagSeconds workers lastBeatAt alarm
  queues { queue waiting running delayed failed }
  failed { id kind queue code failedAt } } }`;
const RETRY = `mutation ($id: Int!) { retryFailedJob(id: $id) }`;
const REMOVE = `mutation ($id: Int!) { removeFailedJob(id: $id) }`;
const TYPE = `query ($name: String!) { __type(name: $name) { fields { name } } }`;
const OVERVIEW = `query { adminOverview { health { service state } } }`;

type Queues = {
  adminQueues: {
    lagSeconds: number;
    workers: number;
    alarm: boolean;
    queues: { queue: string; waiting: number; running: number; delayed: number; failed: number }[];
    failed: { id: number; kind: string; queue: string; code: string }[];
  };
};
type Code = { errors?: { extensions?: Record<string, unknown> }[] };
const codeOf = (res: Code) => res.errors?.[0]?.extensions?.['apiCode'];
const MIN = 60_000;

describe('Admin › Queues', () => {
  let t: TestApp;

  // api mode: no runner, so the rows below stay as they are saved.
  beforeAll(async () => {
    t = await createTestApp({ RUN_MODE: 'api' });
  });
  afterAll(async () => {
    await t.app.close();
    process.env['RUN_MODE'] = 'all';
  });
  beforeEach(async () => {
    await resetDatabase(t.prisma);
    await seedTestUsers(t.prisma);
  });

  const job = (data: Record<string, unknown>) =>
    t.prisma.backgroundJob.create({
      data: { userId: 2, kind: 'apply-kits', runAt: new Date(), ...data },
    });

  it('answers with counts and job types only, never payloads, users or error texts', async () => {
    for (const name of ['AdminQueuesModel', 'QueueCountsModel', 'FailedJobModel']) {
      const res = await t.gql<{ __type: { fields: { name: string }[] } }>(TYPE, { name });
      const fields = res.data?.__type.fields.map((f) => f.name) ?? [];
      expect(fields.length).toBeGreaterThan(0);
      for (const banned of [
        'payload',
        'userId',
        'user',
        'name',
        'email',
        'lastError',
        'checkpoint',
      ])
        expect(fields).not.toContain(banned);
    }
  });

  it('is for admins only', async () => {
    expect(codeOf(await t.asUser(QUEUES))).toBe('ADMIN_ONLY');
    expect(codeOf(await t.asUser(RETRY, { id: 1 }))).toBe('ADMIN_ONLY');
    expect(codeOf(await t.asUser(REMOVE, { id: 1 }))).toBe('ADMIN_ONLY');
  });

  it('counts jobs per queue, and lists the jobs given up today with a short code', async () => {
    const now = Date.now();
    await job({ runAt: new Date(now - 2 * MIN) });
    await job({ runAt: new Date(now + 60 * MIN) });
    await job({
      kind: 'tailor',
      lane: RM_LANE,
      status: 'RUNNING',
      lockedBy: 'w',
      lockedUntil: new Date(now + 60 * MIN),
    });
    const dead = await job({
      kind: 'people-search',
      status: 'DEAD',
      finishedAt: new Date(now - MIN),
      lastError: 'Hunter said TOO_MANY_PAGES for a.secret@x.de',
    });
    await job({
      kind: 'weekly-report',
      status: 'DEAD',
      finishedAt: new Date(now),
      lastError: 'boom',
    });
    // Given up two days ago: not counted any more.
    await job({ status: 'DEAD', finishedAt: new Date(now - 48 * 60 * MIN) });
    await job({ status: 'DONE', finishedAt: new Date(now) });

    const res = await t.gql<Queues>(QUEUES);
    const q = res.data!.adminQueues;
    const row = (name: string) => q.queues.find((r) => r.queue === name);
    expect(q.queues.map((r) => r.queue)).toEqual([
      'ai',
      'resume-matcher',
      'sync',
      'email',
      'system',
    ]);
    expect(row('ai')).toEqual({ queue: 'ai', waiting: 1, running: 0, delayed: 1, failed: 1 });
    expect(row('resume-matcher')).toMatchObject({ running: 1 });
    expect(row('system')).toMatchObject({ failed: 1 });
    expect(q.failed).toEqual([
      expect.objectContaining({ kind: 'weekly-report', queue: 'system', code: 'ERROR' }),
      expect.objectContaining({ id: dead.id, kind: 'people-search', code: 'TOO_MANY_PAGES' }),
    ]);
    expect(JSON.stringify(res)).not.toContain('secret');
    // The oldest due job waited 2 minutes: under the 5-minute alarm.
    expect(q.lagSeconds).toBeGreaterThanOrEqual(119);
  });

  it('shows red when no worker checked in for 60 s or a job waited over 5 minutes', async () => {
    const health = async () =>
      (
        await t.gql<{ adminOverview: { health: { service: string; state: string }[] } }>(OVERVIEW)
      ).data!.adminOverview.health.find((h) => h.service === 'WORKERS')?.state;

    // No worker in api mode, and nothing has beaten yet in this file.
    let q = (await t.gql<Queues>(QUEUES)).data!.adminQueues;
    expect(q).toMatchObject({ workers: 0, alarm: true });
    expect(await health()).toBe('DOWN');

    await t.app.get(HeartbeatService).beat();
    q = (await t.gql<Queues>(QUEUES)).data!.adminQueues;
    expect(q).toMatchObject({ workers: 1, alarm: false });
    expect(await health()).toBe('OK');

    await job({ runAt: new Date(Date.now() - 6 * MIN) });
    q = (await t.gql<Queues>(QUEUES)).data!.adminQueues;
    expect(q.alarm).toBe(true);
  });

  it('puts a given-up job back in the queue, or removes it', async () => {
    const first = await job({
      status: 'DEAD',
      attempts: 3,
      finishedAt: new Date(),
      lastError: 'x',
    });
    const second = await job({ status: 'DEAD', finishedAt: new Date() });
    const queued = await job({});

    expect((await t.gql<{ retryFailedJob: boolean }>(RETRY, { id: first.id })).data).toEqual({
      retryFailedJob: true,
    });
    expect(await t.prisma.backgroundJob.findUnique({ where: { id: first.id } })).toMatchObject({
      status: 'QUEUED',
      attempts: 0,
      lastError: null,
      finishedAt: null,
      publishedAt: null,
    });
    expect((await t.gql(REMOVE, { id: second.id })).data).toEqual({ removeFailedJob: true });
    expect(await t.prisma.backgroundJob.findUnique({ where: { id: second.id } })).toBeNull();

    // Only given-up jobs: a waiting one, or one already removed, is not found.
    expect(codeOf(await t.gql(RETRY, { id: queued.id }))).toBe('JOB_NOT_FOUND');
    expect(codeOf(await t.gql(REMOVE, { id: second.id }))).toBe('JOB_NOT_FOUND');
  });
});
