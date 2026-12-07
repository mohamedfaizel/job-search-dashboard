import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Prisma } from '../src/generated/prisma/client';
import { JobRunnerService } from '../src/outbox/job-runner.service';
import { OutboxService } from '../src/outbox/outbox.service';
import type { JobHandler } from '../src/outbox/outbox.types';
import { bullJobId } from '../src/queue/queue-config';
import { QueueRegistry } from '../src/queue/queue-registry.service';
import { OutboxRelay } from '../src/queue/relay.service';
import { SchedulesService } from '../src/queue/schedules.service';
import { SCHEDULE_TICK } from '../src/queue/worker-adapter.service';
import { RM_LANE } from '../src/resume-matcher/rm-background';
import type { TestApp } from './helpers';
import { createTestApp, resetDatabase, seedTestUsers } from './helpers';

/** Every app in this file runs the BullMQ driver, whatever the rest of the suite uses. */
const BULL = {
  QUEUE_DRIVER: 'bullmq',
  RUN_MODE: 'worker',
  OUTBOX_POLL_MS: '50',
  QUEUE_PERMIT_WAIT_MS: '100',
};
const AI_KIND = 'apply-kits';
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Replaces a kind's handler in one app (the real ones call AI providers). */
function useHandler(t: TestApp, kind: string, handler: JobHandler): void {
  const runner: { handlers: Map<string, JobHandler> } = Object(t.app.get(JobRunnerService));
  runner.handlers.set(kind, handler);
}

/** An outbox row, saved straight in the table (no waiting cap, no relay nudge). */
async function row(
  t: TestApp,
  data: Omit<Prisma.BackgroundJobUncheckedCreateInput, 'userId'> & { userId?: number },
) {
  return t.prisma.backgroundJob.create({ data: { userId: 2, runAt: new Date(), ...data } });
}

describe('BullMQ driver (QUEUE_DRIVER=bullmq)', () => {
  const before = process.env['QUEUE_DRIVER'];
  let apps: TestApp[];
  let t: TestApp;
  let ran: number[];

  beforeAll(async () => {
    // Three worker processes, 4 AI slots each.
    apps = [];
    for (let i = 0; i < 3; i++) apps.push(await createTestApp(BULL));
    t = apps[0]!;
  });
  afterAll(async () => {
    for (const app of apps) await app.app.close();
    if (before === undefined) delete process.env['QUEUE_DRIVER'];
    else process.env['QUEUE_DRIVER'] = before;
    process.env['RUN_MODE'] = 'all';
  });
  beforeEach(async () => {
    await resetDatabase(t.prisma);
    await seedTestUsers(t.prisma);
    ran = [];
    for (const app of apps) {
      useHandler(app, 'q-test', {
        run: (job) => {
          ran.push(job.id);
          return Promise.resolve(undefined);
        },
      });
    }
  });

  it('the same job delivered to two workers at once runs once', async () => {
    const job = await row(t, { kind: 'q-test', publishedAt: new Date(), queue: 'system' });
    // Two deliveries of one row: BullMQ's own copy plus a stray one with another id.
    const system = t.app.get(QueueRegistry).queue('system');
    await Promise.all([
      system.add('q-test', { backgroundJobId: job.id }, { jobId: bullJobId(job.id) }),
      system.add('q-test', { backgroundJobId: job.id }, { jobId: `stray-${String(job.id)}` }),
    ]);
    await vi.waitFor(
      async () => {
        expect(
          (await t.prisma.backgroundJob.findUniqueOrThrow({ where: { id: job.id } })).status,
        ).toBe('DONE');
      },
      { timeout: 10_000 },
    );
    await sleep(300);
    expect(ran).toEqual([job.id]);
    // And straight claims at the same moment: one winner.
    const other = await row(t, { kind: 'q-test' });
    const claims = await Promise.all(
      apps.map((app) => app.app.get(JobRunnerService).claimById(other.id, 2)),
    );
    expect(claims.filter((c) => c && 'job' in c)).toHaveLength(1);
  });

  it('a claim says why it can’t run a job, and when to ask again', async () => {
    const runner = t.app.get(JobRunnerService);
    // Rows an hour ahead, claimed with a clock an hour ahead: the real workers leave them alone.
    const hour = Date.now() + 60 * 60_000;
    const at = new Date(hour);
    const now = new Date(hour + 1_000);
    const claim = (id: number) => runner.claimById(id, 2, now);
    expect(await claim(999_999)).toBeNull();
    const done = await row(t, { kind: 'q-test', status: 'DONE', runAt: at });
    expect(await claim(done.id)).toBeNull();
    // No handler here (another worker version has it): offered again in a second.
    const other = await row(t, { kind: 'q-nobody', runAt: at });
    expect(await claim(other.id)).toEqual({ retryAt: new Date(now.getTime() + 1_000) });
    // Not due yet: when it is.
    const later = await row(t, { kind: 'q-test', runAt: new Date(hour + 60_000) });
    expect(await claim(later.id)).toEqual({ retryAt: later.runAt });
    // Running elsewhere: after its lease (plus one sweep).
    const lease = new Date(hour + 30_000);
    const running = await row(t, {
      kind: 'q-test',
      status: 'RUNNING',
      runAt: at,
      lockedBy: 'w2:abc',
      lockedUntil: lease,
    });
    const busy = await claim(running.id);
    expect(busy && 'retryAt' in busy ? busy.retryAt > lease : false).toBe(true);
    // Two Resume-Matcher runs share one lane: the second waits for the first.
    const [first, second] = [
      await row(t, { kind: 'q-test', lane: RM_LANE, runAt: at }),
      await row(t, { kind: 'q-test', lane: RM_LANE, runAt: at }),
    ];
    expect(await claim(first.id)).toHaveProperty('job');
    expect(await claim(second.id)).toHaveProperty('retryAt');
  });

  it('a worker that lost its lease can’t write', async () => {
    const runner = t.app.get(JobRunnerService);
    const checkpoints: boolean[] = [];
    let release: () => void = () => undefined;
    useHandler(t, 'q-slow', {
      run: async (_job, ctx) => {
        await new Promise<void>((resolve) => {
          release = resolve;
        });
        checkpoints.push(await ctx.checkpoint({ step: 1 }));
        return undefined;
      },
    });
    const job = await row(t, { kind: 'q-slow' });
    const first = await runner.claimById(job.id, 2);
    if (!first || !('job' in first)) throw new Error('not claimed');
    const oldRun = runner.runClaimed(first.job);
    // Its lease runs out; the sweep queues it again and another claim takes it.
    await t.prisma.backgroundJob.update({
      where: { id: job.id },
      data: { lockedUntil: new Date(Date.now() - 1_000) },
    });
    expect(await runner.sweep()).toBe(1);
    const second = await runner.claimById(job.id, 2);
    expect(second && 'job' in second ? second.job.lockedBy : null).not.toBe(first.job.lockedBy);
    release();
    expect(await oldRun).toBe('lost');
    expect(checkpoints).toEqual([false]);
    const saved = await t.prisma.backgroundJob.findUniqueOrThrow({ where: { id: job.id } });
    expect(saved).toMatchObject({ status: 'RUNNING', checkpoint: null, attempts: 2 });
  });

  it('a crash between publish and “mark published” gives one job', async () => {
    // No worker has this kind yet, so it can't run before we look (a worker that gets it
    // hands it back for later without claiming it).
    const job = await row(t, { kind: 'q-held' });
    // The relay added it to BullMQ, then stopped before saving publishedAt.
    await t.app.get(QueueRegistry).publish('system', job);
    await t.app.get(OutboxRelay).publishNow();
    // Another app's relay timer may hold the row (SKIP LOCKED) and save it a moment later.
    await vi.waitFor(async () => {
      const published = await t.prisma.backgroundJob.findUniqueOrThrow({ where: { id: job.id } });
      expect(published).toMatchObject({ status: 'QUEUED', queue: 'system' });
      expect(published.publishedAt).not.toBeNull();
    });
    // The second publish found the same BullMQ job id not yet run and left it alone.
    const queued = await t.app.get(QueueRegistry).queue('system').getJob(bullJobId(job.id));
    expect(await queued?.getState()).toMatch(/^(waiting|prioritized|delayed|active)$/);
    for (const app of apps) {
      useHandler(app, 'q-held', {
        run: (held) => {
          ran.push(held.id);
          return Promise.resolve(undefined);
        },
      });
    }
    await t.app.get(JobRunnerService).drain(10_000);
    expect(ran).toEqual([job.id]);
    const saved = await t.prisma.backgroundJob.findUniqueOrThrow({ where: { id: job.id } });
    expect(saved.status).toBe('DONE');
  });

  it('a killed worker’s job finishes elsewhere', async () => {
    const job = await row(t, { kind: 'q-test' });
    // A worker claimed it and died: RUNNING, its lease ran out, BullMQ lost track of it.
    await t.prisma.backgroundJob.update({
      where: { id: job.id },
      data: {
        status: 'RUNNING',
        attempts: 1,
        lockedBy: 'dead-worker:1',
        lockedUntil: new Date(Date.now() - 1_000),
        publishedAt: new Date(),
      },
    });
    expect(await apps[1]!.app.get(JobRunnerService).sweep()).toBe(1);
    await t.app.get(JobRunnerService).drain(10_000);
    expect(ran).toEqual([job.id]);
    expect(await t.prisma.backgroundJob.findUniqueOrThrow({ where: { id: job.id } })).toMatchObject(
      { status: 'DONE', attempts: 2 },
    );
  });

  it('one user never has more than 2 AI jobs running; another user’s job starts at once', async () => {
    const running = new Map<number, number>();
    const peak = new Map<number, number>();
    for (const app of apps) {
      useHandler(app, AI_KIND, {
        run: async (job) => {
          const user = job.userId ?? 0;
          running.set(user, (running.get(user) ?? 0) + 1);
          peak.set(user, Math.max(peak.get(user) ?? 0, running.get(user) ?? 0));
          await sleep(150);
          running.set(user, (running.get(user) ?? 1) - 1);
          return undefined;
        },
      });
    }
    await t.prisma.backgroundJob.createMany({
      data: Array.from({ length: 30 }, () => ({ kind: AI_KIND, userId: 2 })),
    });
    // Sampled from the database every 100 ms, across all three workers.
    let sampledPeak = 0;
    const sampler = setInterval(() => {
      void t.prisma.backgroundJob
        .count({ where: { userId: 2, status: 'RUNNING', kind: AI_KIND } })
        .then((n) => {
          sampledPeak = Math.max(sampledPeak, n);
        });
    }, 100);
    for (const app of apps) void app.app.get(OutboxRelay).publishNow();
    await vi.waitFor(
      async () => {
        expect(
          await t.prisma.backgroundJob.count({ where: { userId: 2, status: 'DONE' } }),
        ).toBeGreaterThan(3);
      },
      { timeout: 20_000 },
    );
    // User 1's job starts while user 2 still has many waiting.
    const other = await row(t, { kind: AI_KIND, userId: 1 });
    t.app.get(OutboxService).nudge();
    await vi.waitFor(
      async () => {
        expect(
          (await t.prisma.backgroundJob.findUniqueOrThrow({ where: { id: other.id } })).status,
        ).toBe('DONE');
      },
      { timeout: 5_000 },
    );
    expect(
      await t.prisma.backgroundJob.count({ where: { userId: 2, status: 'QUEUED' } }),
    ).toBeGreaterThan(0);
    await vi.waitFor(
      async () => {
        expect(await t.prisma.backgroundJob.count({ where: { userId: 2, status: 'DONE' } })).toBe(
          30,
        );
      },
      { timeout: 60_000, interval: 200 },
    );
    clearInterval(sampler);
    expect(peak.get(2)).toBe(2);
    expect(sampledPeak).toBeLessThanOrEqual(2);
    // Permit waits are not retries: every job ran on its first attempt.
    const attempts = await t.prisma.backgroundJob.findMany({
      where: { userId: 2 },
      select: { attempts: true },
    });
    expect(new Set(attempts.map((a) => a.attempts))).toEqual(new Set([1]));
  }, 90_000);

  it('a crashed job’s permit frees when its lease ends; a permit wait uses no attempt', async () => {
    const runner = t.app.get(JobRunnerService);
    // The workers must not run these rows while we claim by hand: one could take `next` first,
    // or run the crashed job again once its lease ends and hold the permit we expect to free.
    for (const app of apps) await app.app.get(QueueRegistry).pause();
    try {
      // Two RUNNING AI jobs: one live, one whose worker crashed (lease over).
      await row(t, {
        kind: AI_KIND,
        status: 'RUNNING',
        lockedBy: 'w:1',
        lockedUntil: new Date(Date.now() + 60_000),
      });
      const crashed = await row(t, {
        kind: AI_KIND,
        status: 'RUNNING',
        lockedBy: 'w:2',
        lockedUntil: new Date(Date.now() + 60_000),
      });
      const next = await row(t, { kind: AI_KIND, runAt: new Date(Date.now() - 1_000) });
      const waiting = await runner.claimById(next.id, 2);
      expect(waiting && 'retryAt' in waiting).toBe(true);
      expect(
        (await t.prisma.backgroundJob.findUniqueOrThrow({ where: { id: next.id } })).attempts,
      ).toBe(0);
      await t.prisma.backgroundJob.update({
        where: { id: crashed.id },
        data: { lockedUntil: new Date(Date.now() - 1) },
      });
      const claimed = await runner.claimById(next.id, 2);
      expect(claimed && 'job' in claimed ? claimed.job.attempts : 0).toBe(1);
    } finally {
      await t.prisma.backgroundJob.deleteMany();
      for (const app of apps) app.app.get(QueueRegistry).resume();
    }
  });

  it('the 21st waiting AI job is refused with TOO_MANY_JOBS', async () => {
    const outbox = t.app.get(OutboxService);
    // The relay must not start them while we count.
    for (const app of apps) await app.app.get(QueueRegistry).pause();
    try {
      for (let i = 0; i < 20; i++) {
        expect(
          await outbox.enqueue({
            kind: 'people-search',
            userId: 2,
            runAt: new Date(Date.now() + 60_000),
          }),
        ).toBe(true);
      }
      await expect(outbox.enqueue({ kind: 'people-search', userId: 2 })).rejects.toMatchObject({
        response: { code: 'TOO_MANY_JOBS' },
      });
      // Another user, and non-AI work, are not affected.
      expect(
        await outbox.enqueue({
          kind: 'people-search',
          userId: 1,
          runAt: new Date(Date.now() + 60_000),
        }),
      ).toBe(true);
      expect(
        await outbox.enqueue({ kind: 'q-test', userId: 2, runAt: new Date(Date.now() + 60_000) }),
      ).toBe(true);
      // The admin's limit is used.
      await t.prisma.appSetting.upsert({
        where: { id: 1 },
        create: { id: 1, waitingJobsPerUser: 25 },
        update: { waitingJobsPerUser: 25 },
      });
      expect(
        await outbox.enqueue({
          kind: 'people-search',
          userId: 2,
          runAt: new Date(Date.now() + 60_000),
        }),
      ).toBe(true);
    } finally {
      await t.prisma.backgroundJob.deleteMany();
      for (const app of apps) app.app.get(QueueRegistry).resume();
    }
  });

  it('with 3 workers each timed task fires once per period', async () => {
    const fired: number[] = [];
    for (const app of apps) {
      const schedules: { targets: Map<string, () => Promise<unknown>> } = Object(
        app.app.get(SchedulesService),
      );
      schedules.targets.set('Test.tick', () => {
        fired.push(Date.now());
        return Promise.resolve();
      });
    }
    const system = t.app.get(QueueRegistry).queue('system');
    const ticks: number[] = [];
    system.on('waiting', () => undefined);
    await system.upsertJobScheduler(
      'Test.tick',
      { every: 400 },
      {
        name: SCHEDULE_TICK,
        data: { target: 'Test.tick' },
      },
    );
    await sleep(2_100);
    await system.removeJobScheduler('Test.tick');
    // A tick that already started runs to the end: count only once none is waiting or running,
    // else a run can be in `fired` before its job shows as completed.
    await vi.waitFor(
      async () => {
        const counts = await system.getJobCounts('waiting', 'active', 'prioritized');
        if (Object.values(counts).some((n) => n > 0)) throw new Error('ticks still running');
      },
      { timeout: 3_000, interval: 50 },
    );
    const jobs = await system.getJobs(['completed']);
    for (const job of jobs)
      if ((job.data as { target?: string }).target === 'Test.tick') ticks.push(job.timestamp);
    expect(fired.length).toBeGreaterThanOrEqual(4);
    // One run per tick: as many runs as ticks, never two for one.
    expect(fired).toHaveLength(ticks.length);
  });

  it('installs a scheduler for every @Cron timer', async () => {
    const schedules = t.app.get(SchedulesService);
    const names = schedules.timers().map((timer) => timer.name);
    expect(names).toEqual(
      expect.arrayContaining(['GmailService.syncEveryone', 'SchedulerService.tick']),
    );
    await schedules.upsertAll();
    const installed = (await t.app.get(QueueRegistry).queue('system').getJobSchedulers()).map(
      (s) => s.key,
    );
    expect(installed.sort()).toEqual([...new Set(names)].sort());
  });

  it('fan-out jobs are one per user and period, however often the tick fires', async () => {
    const schedules = t.app.get(SchedulesService);
    const done: number[] = [];
    // Registered in every app, like a real feature module.
    for (const app of apps) {
      app.app.get(SchedulesService).fanOut({
        cron: 'Test.fanOut',
        kind: 'fan-out:test',
        users: () => Promise.resolve([1, 2]),
        run: (userId) => {
          done.push(userId);
          return Promise.resolve();
        },
      });
    }
    const hour = Date.UTC(2026, 11, 7, 9, 0);
    await schedules.fire('Test.fanOut', hour);
    await schedules.fire('Test.fanOut', hour);
    await schedules.fire('Test.fanOut', hour + 60 * 60_000);
    await t.app.get(JobRunnerService).drain(10_000);
    const jobs = await t.prisma.backgroundJob.findMany({ where: { kind: 'fan-out:test' } });
    expect(jobs).toHaveLength(4);
    expect(jobs.every((j) => j.status === 'DONE' && j.priority === 10)).toBe(true);
    expect(done.sort()).toEqual([1, 1, 2, 2]);
    expect(() => {
      schedules.fanOut({
        cron: 'x',
        kind: 'bad',
        users: () => Promise.resolve([]),
        run: () => Promise.resolve(),
      });
    }).toThrow(/fan-out:/);
  });

  it('a job that throws is tried again later, then given up with onDead', async () => {
    const deadIds: number[] = [];
    for (const app of apps) {
      useHandler(app, 'q-fail', {
        run: () => Promise.reject(new Error('boom')),
        onDead: (job) => {
          deadIds.push(job.id);
          return Promise.resolve();
        },
      });
    }
    const job = await row(t, { kind: 'q-fail', maxAttempts: 2 });
    t.app.get(OutboxService).nudge();
    await vi.waitFor(
      async () => {
        const saved = await t.prisma.backgroundJob.findUniqueOrThrow({ where: { id: job.id } });
        expect(saved).toMatchObject({ status: 'QUEUED', attempts: 1 });
        expect(saved.runAt.getTime()).toBeGreaterThan(Date.now());
      },
      { timeout: 10_000 },
    );
    // The retry waits in BullMQ as a delayed job. Make it due; drain() promotes it.
    await t.prisma.backgroundJob.update({ where: { id: job.id }, data: { runAt: new Date() } });
    await t.app.get(JobRunnerService).drain(10_000);
    const saved = await t.prisma.backgroundJob.findUniqueOrThrow({ where: { id: job.id } });
    expect(saved).toMatchObject({ status: 'DEAD', attempts: 2, lastError: 'boom' });
    expect(deadIds).toEqual([job.id]);
    const failed = await t.app.get(QueueRegistry).queue('system').getJob(bullJobId(job.id));
    expect(await failed?.getState()).toBe('failed');
  });
});
