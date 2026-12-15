import type { ConfigService } from '@nestjs/config';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BackgroundJob } from '../src/generated/prisma/client';
import { JobRunnerService } from '../src/outbox/job-runner.service';
import { OutboxService } from '../src/outbox/outbox.service';
import type { JobContext, JobHandler, JobResult } from '../src/outbox/outbox.types';
import { PermanentJobError } from '../src/outbox/outbox.types';
import type { TestApp } from './helpers';
import { createTestApp, resetDatabase, seedTestUsers } from './helpers';

const LEASE_MS = 5 * 60 * 1000;

/** A runner like another process would have: its own worker id, same database. */
function runner(t: TestApp, env: Record<string, string> = {}) {
  const config = { get: (name: string) => env[name] } as unknown as ConfigService;
  return new JobRunnerService(t.prisma, config);
}

/** No AI permit limit in these tests: they test the claim itself. */
const NO_LIMIT = 1_000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('background job outbox', () => {
  let t: TestApp;
  let outbox: OutboxService;
  let ran: number[];
  let dead: number[];
  /** Fails the first `failures` runs of each job, then works. */
  let failures: number;
  const tries = new Map<number, number>();

  const handler: JobHandler = {
    run: async (job: BackgroundJob) => {
      const n = (tries.get(job.id) ?? 0) + 1;
      tries.set(job.id, n);
      if (n <= failures) throw new Error(`try ${n} failed`);
      await sleep(5);
      ran.push(job.id);
    },
    onDead: (job: BackgroundJob) => {
      dead.push(job.id);
      return Promise.resolve();
    },
  };

  function twoWorkers(env: Record<string, string> = {}) {
    const a = runner(t, env);
    const b = runner(t, env);
    a.register('test', handler);
    b.register('test', handler);
    return [a, b] as const;
  }

  beforeAll(async () => {
    // The app's own runner stays off: these tests drive the runners themselves.
    t = await createTestApp({ OUTBOX_RUNNER_ENABLED: 'false' });
    outbox = t.app.get(OutboxService);
  });
  afterAll(async () => {
    await t.app.close();
  });
  beforeEach(async () => {
    await resetDatabase(t.prisma);
    await seedTestUsers(t.prisma);
    ran = [];
    dead = [];
    failures = 0;
    tries.clear();
  });

  const job = (id: number) => t.prisma.backgroundJob.findUniqueOrThrow({ where: { id } });

  /**
   * What a BullMQ worker does when it hears about each waiting row, oldest first: claims the
   * first one it may run (claimById). Null when it may run none now.
   */
  async function claim(r: JobRunnerService): Promise<BackgroundJob | null> {
    const due = await t.prisma.backgroundJob.findMany({
      where: { status: 'QUEUED', runAt: { lte: new Date() } },
      orderBy: [{ runAt: 'asc' }, { id: 'asc' }],
    });
    for (const row of due) {
      const result = await r.claimById(row.id, NO_LIMIT);
      if (result && 'job' in result) return result.job;
    }
    return null;
  }

  /** Runs every due job this runner can claim, until none is left (like BullMQ's drain). */
  async function drain(r: JobRunnerService): Promise<void> {
    for (;;) {
      const runs: Promise<unknown>[] = [];
      for (let next = await claim(r); next; next = await claim(r)) runs.push(r.runClaimed(next));
      if (runs.length === 0) return;
      await Promise.all(runs);
    }
  }

  /** The worker id in a claim's token (each claim adds its own short suffix). */
  const workerOf = (lockedBy: string | null) => lockedBy?.slice(0, lockedBy.lastIndexOf(':'));

  it('runs a saved job once and marks it done', async () => {
    const [a] = twoWorkers();
    expect(await outbox.enqueue({ kind: 'test', userId: 1, dedupeKey: 'k' })).toBe(true);

    await drain(a);

    const [row] = await t.prisma.backgroundJob.findMany();
    expect(ran).toEqual([row!.id]);
    expect(row).toMatchObject({
      status: 'DONE',
      attempts: 1,
      dedupeKey: null,
      lockedBy: null,
      runningLane: null,
    });
  });

  it('keeps one waiting or running job per dedupe key, and allows a new one after it ends', async () => {
    const [a] = twoWorkers();
    expect(await outbox.enqueue({ kind: 'test', dedupeKey: 'same' })).toBe(true);
    expect(await outbox.enqueue({ kind: 'test', dedupeKey: 'same' })).toBe(false);
    const claimed = await claim(a);
    expect(await outbox.enqueue({ kind: 'test', dedupeKey: 'same' })).toBe(false);
    expect(await outbox.activeKeys(['same', 'other'])).toEqual(new Set(['same']));

    await t.prisma.backgroundJob.update({
      where: { id: claimed!.id },
      data: { status: 'DONE', dedupeKey: null, runningLane: null },
    });
    expect(await outbox.enqueue({ kind: 'test', dedupeKey: 'same' })).toBe(true);
    expect(await t.prisma.backgroundJob.count()).toBe(2);
  });

  it('never gives the same job to two workers claiming at the same time', async () => {
    const [a, b] = twoWorkers();
    for (let i = 0; i < 20; i += 1) await outbox.enqueue({ kind: 'test' });

    const claims: (BackgroundJob | null)[] = [];
    for (let round = 0; round < 15; round += 1) {
      claims.push(...(await Promise.all([claim(a), claim(b)])));
    }

    const ids = claims.filter((c) => c !== null).map((c) => c.id);
    expect(ids).toHaveLength(20);
    expect(new Set(ids).size).toBe(20);
    const owners = new Set(claims.filter((c) => c !== null).map((c) => workerOf(c.lockedBy)));
    expect(owners).toEqual(new Set([a.workerId, b.workerId]));
  });

  it('runs every job exactly once when two workers drain the queue together', async () => {
    const [a, b] = twoWorkers();
    for (let i = 0; i < 12; i += 1) await outbox.enqueue({ kind: 'test' });

    await Promise.all([drain(a), drain(b)]);

    expect(ran).toHaveLength(12);
    expect(new Set(ran).size).toBe(12);
    expect(await t.prisma.backgroundJob.count({ where: { status: 'DONE' } })).toBe(12);
  });

  it('runs jobs of one lane one at a time, even across workers', async () => {
    const [a, b] = twoWorkers();
    await outbox.enqueue({ kind: 'test', lane: 'resume-matcher' });
    await outbox.enqueue({ kind: 'test', lane: 'resume-matcher' });
    await outbox.enqueue({ kind: 'test', lane: 'other' });

    const [first, second] = await Promise.all([claim(a), claim(b)]);
    const third = await claim(a);
    const claimed = [first, second, third].filter((c) => c !== null);

    expect(claimed.map((c) => c.lane).sort()).toEqual(['other', 'resume-matcher']);
    expect(await claim(b)).toBeNull();
  });

  it('gives a crashed worker’s job to another worker once its lease runs out', async () => {
    const [crashed, healthy] = twoWorkers();
    await outbox.enqueue({ kind: 'test', userId: 1, dedupeKey: 'crash' });
    const claimed = await claim(crashed); // ...and the process dies before running it.

    expect(await healthy.sweep(new Date())).toBe(0); // the lease is still good
    expect(await claim(healthy)).toBeNull();
    expect(await healthy.sweep(new Date(Date.now() + LEASE_MS + 1_000))).toBe(1);
    expect(await job(claimed!.id)).toMatchObject({
      status: 'QUEUED',
      attempts: 1,
      dedupeKey: 'crash',
      lockedBy: null,
      lastError: expect.stringMatching(/lease ran out/),
    });

    await drain(healthy);

    expect(ran).toEqual([claimed!.id]);
    expect(await job(claimed!.id)).toMatchObject({ status: 'DONE', attempts: 2 });
    // The crashed worker can no longer change the job.
    const { count } = await t.prisma.backgroundJob.updateMany({
      where: { id: claimed!.id, lockedBy: claimed!.lockedBy },
      data: { progress: { stale: true } },
    });
    expect(count).toBe(0);
  });

  it('renews the lease of a long job so it is not taken over while it runs', async () => {
    const [a] = twoWorkers({ OUTBOX_LEASE_MS: '600' });
    const slow: JobHandler = {
      run: async () => {
        await sleep(1_500);
      },
    };
    a.register('slow', slow);
    await outbox.enqueue({ kind: 'slow' });

    const draining = drain(a);
    for (let i = 0; i < 6; i += 1) {
      await sleep(250);
      await a.sweep(new Date());
    }
    await draining;

    const [row] = await t.prisma.backgroundJob.findMany();
    expect(row).toMatchObject({ status: 'DONE', attempts: 1 });
  });

  it('retries a failed job later, then gives up after maxAttempts', async () => {
    failures = 1;
    const [a] = twoWorkers({ OUTBOX_RETRY_MS: '60000' });
    await outbox.enqueue({ kind: 'test', maxAttempts: 2 });
    await drain(a);
    const [first] = await t.prisma.backgroundJob.findMany();
    expect(first).toMatchObject({ status: 'QUEUED', attempts: 1, lastError: 'try 1 failed' });
    expect(first!.runAt.getTime()).toBeGreaterThan(Date.now() + 50_000);

    // Not due yet: nothing runs. Then it is due and works.
    await drain(a);
    expect(ran).toEqual([]);
    await t.prisma.backgroundJob.update({ where: { id: first!.id }, data: { runAt: new Date() } });
    await drain(a);
    expect(ran).toEqual([first!.id]);

    failures = 5;
    await outbox.enqueue({ kind: 'test', maxAttempts: 1, dedupeKey: 'doomed' });
    await drain(a);
    const doomed = await t.prisma.backgroundJob.findFirstOrThrow({
      where: { lastError: { not: null }, id: { not: first!.id } },
    });
    expect(doomed).toMatchObject({ status: 'DEAD', attempts: 1, dedupeKey: null });
    expect(dead).toEqual([doomed.id]);
  });

  it('gives up a crashed job after its last attempt and calls onDead once', async () => {
    const [crashed, healthy] = twoWorkers();
    await outbox.enqueue({ kind: 'test', maxAttempts: 1 });
    const claimed = await claim(crashed);
    const later = new Date(Date.now() + LEASE_MS + 1_000);

    const found = await Promise.all([healthy.sweep(later), crashed.sweep(later)]);

    expect(found[0] + found[1]).toBe(1);
    expect(await job(claimed!.id)).toMatchObject({ status: 'DEAD' });
    expect(dead).toEqual([claimed!.id]);
  });

  it('saves a job with the change that needs it, or not at all', async () => {
    await expect(
      t.prisma.$transaction(async (tx) => {
        await outbox.enqueue({ kind: 'test', userId: 1 }, tx);
        throw new Error('the change failed');
      }),
    ).rejects.toThrow('the change failed');
    expect(await t.prisma.backgroundJob.count()).toBe(0);
  });

  it('adds work to the job that is still waiting instead of saving another', async () => {
    const add = (ids: number[]) =>
      outbox.enqueueOrMerge({ kind: 'test', userId: 1 }, (waiting) => ({
        ids: [...((waiting as { ids?: number[] } | null)?.ids ?? []), ...ids],
      }));
    await add([1]);
    await add([2, 3]);

    const rows = await t.prisma.backgroundJob.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]!.payload).toEqual({ ids: [1, 2, 3] });
  });

  it('deletes finished jobs after a week', async () => {
    const [a] = twoWorkers();
    await outbox.enqueue({ kind: 'test' });
    await drain(a);
    await a.sweep(new Date(Date.now() + 8 * 24 * 60 * 60 * 1000));
    expect(await t.prisma.backgroundJob.count()).toBe(0);
  });

  it('never lets an old run of a job change it after the job was claimed again', async () => {
    // One process claims the job twice (its first run was too slow).
    const a = runner(t);
    const gates: (() => void)[] = [];
    const contexts: JobContext[] = [];
    a.register('slow', {
      run: (_job, ctx) => {
        contexts.push(ctx);
        return new Promise<undefined>((resolve) => {
          gates.push(() => {
            resolve(undefined);
          });
        });
      },
    });
    await outbox.enqueue({ kind: 'slow', userId: 1 });
    void a.runClaimed((await claim(a))!);
    await vi.waitFor(() => {
      expect(gates).toHaveLength(1);
    });
    const [row] = await t.prisma.backgroundJob.findMany();
    // Its lease runs out; the sweep puts it back and the same process claims it again.
    await t.prisma.backgroundJob.update({
      where: { id: row!.id },
      data: { lockedUntil: new Date(Date.now() - 1_000) },
    });
    expect(await a.sweep()).toBe(1);
    const second = a.runClaimed((await claim(a))!);
    await vi.waitFor(() => {
      expect(gates).toHaveLength(2);
    });

    // The old run can't save its checkpoint, and finishing it changes nothing.
    expect(await contexts[0]!.checkpoint({ done: ['x'] })).toBe(false);
    expect(contexts[0]!.stillOwned()).toBe(false);
    gates[0]!();
    await sleep(100);
    expect(await job(row!.id)).toMatchObject({ status: 'RUNNING', attempts: 2, checkpoint: null });

    // The new run owns it.
    expect(await contexts[1]!.checkpoint({ done: ['y'] })).toBe(true);
    gates[1]!();
    expect(await second).toBe('done');
    expect(await job(row!.id)).toMatchObject({ status: 'DONE', checkpoint: { done: ['y'] } });
  });

  describe('how a run ended', () => {
    const outcomes: (JobResult | undefined | Error)[] = [];
    function classifying() {
      const a = runner(t);
      a.register('outcome', {
        run: () => {
          const next = outcomes.shift();
          return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
        },
        onDead: (row) => {
          dead.push(row.id);
          return Promise.resolve();
        },
      });
      return a;
    }
    async function runOne(...results: (JobResult | undefined | Error)[]) {
      outcomes.push(...results);
      const a = classifying();
      await outbox.enqueue({ kind: 'outcome', userId: 1, maxAttempts: 3 });
      await drain(a);
      const [row] = await t.prisma.backgroundJob.findMany();
      return row!;
    }

    it('marks a run that succeeded DONE', async () => {
      expect(await runOne(undefined)).toMatchObject({ status: 'DONE', lastError: null });
    });

    it('marks a partly failed run DONE with a note, and does not run it again', async () => {
      const row = await runOne({ status: 'partial', note: '1 of 2 apply kits written' });
      expect(row).toMatchObject({
        status: 'DONE',
        attempts: 1,
        lastError: '1 of 2 apply kits written',
      });
    });

    it('ends a failure the handler recorded at once, without retries or onDead', async () => {
      const row = await runOne({ status: 'failed', error: 'No apply kit written: NO_KEY' });
      expect(row).toMatchObject({
        status: 'DEAD',
        attempts: 1,
        lastError: 'No apply kit written: NO_KEY',
      });
      expect(row.deadHandledAt).not.toBeNull();
      expect(dead).toEqual([]);
    });

    it('ends a permanent error at once and runs onDead', async () => {
      const row = await runOne(new PermanentJobError('the job was deleted'));
      expect(row).toMatchObject({ status: 'DEAD', attempts: 1, lastError: 'the job was deleted' });
      expect(dead).toEqual([row.id]);
      expect(row.deadHandledAt).not.toBeNull();
    });

    it('tries a retryable error again later', async () => {
      const row = await runOne(new Error('database not reachable'));
      expect(row).toMatchObject({ status: 'QUEUED', attempts: 1 });
      expect(row.runAt.getTime()).toBeGreaterThan(Date.now());
      expect(dead).toEqual([]);
    });
  });

  describe('onDead after a crash', () => {
    /** A job given up whose onDead didn't finish: its process stopped in the middle of it. */
    const half = (kind: string, finishedAt = new Date(Date.now() - 3 * 60 * 1000)) =>
      t.prisma.backgroundJob.create({
        data: { kind, userId: 1, status: 'DEAD', attempts: 3, finishedAt },
      });

    it('runs onDead again later, once, when it did not finish', async () => {
      const [a, b] = twoWorkers();
      const row = await half('test');

      // Two processes sweep at the same time: one of them runs it.
      await Promise.all([a.sweep(), b.sweep()]);
      expect(dead).toEqual([row.id]);
      expect((await job(row.id)).deadHandledAt).not.toBeNull();

      await a.sweep(new Date(Date.now() + 10 * 60 * 1000));
      expect(dead).toEqual([row.id]);
    });

    it('waits a little before running it again, so a slow onDead can finish', async () => {
      const [a] = twoWorkers();
      const row = await half('test', new Date());
      await a.sweep();
      expect(dead).toEqual([]);
      await a.sweep(new Date(Date.now() + 3 * 60 * 1000));
      expect(dead).toEqual([row.id]);
    });

    it('tries a failed onDead again, and leaves it to a process that has the handler', async () => {
      const a = runner(t);
      let fails = 1;
      a.register('flaky', {
        run: () => Promise.resolve(undefined),
        onDead: (row) => {
          if (fails-- > 0) return Promise.reject(new Error('db down'));
          dead.push(row.id);
          return Promise.resolve();
        },
      });
      const [other] = twoWorkers();
      const row = await half('flaky');

      await other.sweep();
      expect((await job(row.id)).deadHandledAt).toBeNull();
      await a.sweep();
      expect(dead).toEqual([]);
      expect((await job(row.id)).deadHandledAt).toBeNull();
      await a.sweep(new Date(Date.now() + 3 * 60 * 1000));
      expect(dead).toEqual([row.id]);
      expect((await job(row.id)).deadHandledAt).not.toBeNull();
    });
  });
});
