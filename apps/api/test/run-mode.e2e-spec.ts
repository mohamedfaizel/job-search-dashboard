import type { INestApplicationContext } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { BackgroundJobStatus } from '../src/generated/prisma/enums';
import type { KitJob } from '../src/nightly-kits/nightly-kits.service';
import { NightlyKitsService } from '../src/nightly-kits/nightly-kits.service';
import { JobRunnerService } from '../src/outbox/job-runner.service';
import { OutboxService } from '../src/outbox/outbox.service';
import { queueDriver } from '../src/queue/queue-config';
import { QueueRegistry } from '../src/queue/queue-registry.service';
import { startWorker } from '../src/worker';
import type { TestApp } from './helpers';
import { createTestApp, resetDatabase, saveAiKey, seedTestUsers } from './helpers';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const KIT_REPLY = `=== RESUME ===
Data Engineer
Python, SQL. German: A2.
=== COVER LETTER ===
Dear team, I would like to join you.
=== FORM ANSWERS ===
Notice period: 1 month
=== CHECK ===
- Changes: none`;

const KIT_RUN = /* GraphQL */ `
  query {
    kitRun {
      running
      total
      done
      written
    }
  }
`;

interface KitRun {
  kitRun: { running: boolean; total: number; done: number; written: number } | null;
}

/** Waits until `check` returns something, or fails after `ms`. */
async function until<T>(check: () => Promise<T | null | undefined | false>, ms = 10_000) {
  const end = Date.now() + ms;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > end) throw new Error('Timed out waiting');
    await sleep(25);
  }
}

/** The timed tasks set up in this app: @Cron timers (Postgres driver) or job schedulers (BullMQ). */
async function timersIn(app: INestApplicationContext): Promise<number> {
  if (queueDriver() === 'postgres') {
    return app.get(SchedulerRegistry, { strict: false }).getCronJobs().size;
  }
  const system = app.get(QueueRegistry).queue('system');
  return vi.waitFor(async () => {
    const count = (await system.getJobSchedulers()).length;
    if (count === 0) throw new Error('No job schedulers yet');
    return count;
  });
}

describe('RUN_MODE (API and worker in separate processes)', () => {
  /** RUN_MODE=api: answers requests, runs no jobs and no crons. */
  let api: TestApp;
  /** RUN_MODE=worker: runs jobs and crons. */
  let worker: TestApp;
  const real = globalThis.fetch;
  let releaseAi: () => void = () => undefined;

  beforeAll(async () => {
    api = await createTestApp({ RUN_MODE: 'api', OUTBOX_POLL_MS: '50' });
    worker = await createTestApp({ RUN_MODE: 'worker', OUTBOX_POLL_MS: '50' });
  });
  afterAll(async () => {
    await api.app.close();
    await worker.app.close();
    process.env['RUN_MODE'] = 'all';
  });
  beforeEach(async () => {
    await resetDatabase(api.prisma);
    await seedTestUsers(api.prisma);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('runs no crons and no background jobs in an api process', () => {
    expect(api.app.get(JobRunnerService).started).toBe(false);
    expect(() => api.app.get(SchedulerRegistry, { strict: false })).toThrow();
  });

  it('runs the crons and the background jobs in a worker process', async () => {
    expect(worker.app.get(JobRunnerService).started).toBe(true);
    expect(await timersIn(worker.app)).toBeGreaterThan(0);
  });

  it('a job saved by the api process is run by the worker, never by the api', async () => {
    const ranBy: string[] = [];
    api.app.get(JobRunnerService).register('run-mode-test', {
      run: () => {
        ranBy.push('api');
        return Promise.resolve(undefined);
      },
    });
    worker.app.get(JobRunnerService).register('run-mode-test', {
      run: () => {
        ranBy.push('worker');
        return Promise.resolve(undefined);
      },
    });

    await api.app.get(OutboxService).enqueue({ kind: 'run-mode-test', userId: 2 });
    const done = await until(async () => {
      const row = await api.prisma.backgroundJob.findFirst({ where: { kind: 'run-mode-test' } });
      return row?.status === BackgroundJobStatus.DONE ? row : null;
    });
    expect(done.lockedBy).toBeNull();
    expect(ranBy).toEqual(['worker']);
  });

  it('shows the apply-kit status in the api process while the worker writes the kits', async () => {
    await api.prisma.profile.create({ data: { userId: 1, resumeText: 'Data Engineer. Python.' } });
    const company = await api.prisma.company.create({ data: { name: 'Acme' } });
    for (const id of ['a', 'b']) {
      await api.prisma.job.create({
        data: {
          id,
          source: 'MANUAL',
          title: `Data Engineer ${id}`,
          companyId: company.id,
          postedAt: new Date(),
          description: 'We need Python and SQL.',
          listedFor: { create: { userId: 1 } },
        },
      });
    }
    await saveAiKey(api.gql);
    // The fake AI holds its first answer until the test has seen the run going.
    const held = new Promise<void>((resolve) => {
      releaseAi = resolve;
    });
    let calls = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input instanceof Request ? input.url : input);
      if (!url.includes('api.anthropic.com')) return real(input, init);
      if (url.includes('/v1/models')) return Response.json({ data: [{ id: 'claude-sonnet-5-5' }] });
      calls += 1;
      if (calls === 1) await held;
      return Response.json({
        content: [{ type: 'text', text: KIT_REPLY }],
        usage: { input_tokens: 1000, output_tokens: 3000 },
      });
    });

    const jobs: KitJob[] = ['a', 'b'].map((id) => ({
      jobId: id,
      title: `Data Engineer ${id}`,
      company: 'Acme',
      target: 70,
    }));
    await api.app.get(NightlyKitsService).queue(1, jobs);

    // While the worker writes kit 1 of 2, the api process (which never ran it) shows it.
    const going = await until(async () => {
      const res = await api.gql<KitRun>(KIT_RUN);
      const run = res.data?.kitRun;
      return run?.running && calls === 1 ? run : null;
    });
    expect(going).toMatchObject({ running: true, total: 2, written: 0 });
    releaseAi();

    const finished = await until(async () => {
      const res = await api.gql<KitRun>(KIT_RUN);
      const run = res.data?.kitRun;
      return run && !run.running && run.written === 2 ? run : null;
    });
    expect(finished).toMatchObject({ running: false, total: 2, done: 2, written: 2 });
    // The worker keeps nothing of the run in memory once it ended.
    const service: { runs: Map<number, unknown>; jobs: Map<number, unknown> } = Object(
      worker.app.get(NightlyKitsService),
    );
    await until(() => Promise.resolve(service.runs.size === 0 && service.jobs.size === 0));
  });
  it('a stopping worker lets its running job finish first (safe stop)', async () => {
    const stopping = await createTestApp({ RUN_MODE: 'worker', OUTBOX_POLL_MS: '50' });
    // With BullMQ the other worker must not take the job first (it has no handler for it).
    await worker.app.get(QueueRegistry).pause();
    let finish: () => void = () => undefined;
    const slow = new Promise<void>((resolve) => {
      finish = resolve;
    });
    // Only the stopping worker knows this kind, so it is the one that claims it.
    stopping.app.get(JobRunnerService).register('run-mode-slow', {
      run: async () => {
        await slow;
        return undefined;
      },
    });
    await api.app.get(OutboxService).enqueue({ kind: 'run-mode-slow', userId: 2 });
    await until(async () => {
      const row = await api.prisma.backgroundJob.findFirst({ where: { kind: 'run-mode-slow' } });
      return row?.status === BackgroundJobStatus.RUNNING;
    });

    // Like SIGTERM: close() waits for the running job (up to 30 s) before the app goes away.
    const closed = stopping.app.close();
    await sleep(200);
    finish();
    await closed;
    const row = await api.prisma.backgroundJob.findFirstOrThrow({
      where: { kind: 'run-mode-slow' },
    });
    expect(row.status).toBe(BackgroundJobStatus.DONE);
    worker.app.get(QueueRegistry).resume();
  });

  it('the worker entry point starts jobs and crons, and opens no web port', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const app = await startWorker();
    try {
      expect(process.env['RUN_MODE']).toBe('worker');
      expect(app.get(JobRunnerService).started).toBe(true);
      expect(await timersIn(app)).toBeGreaterThan(0);
      // init() only, never listen(): no HTTP server is bound to a port.
      const server = app.getHttpServer() as { listening?: boolean };
      expect(server.listening).toBe(false);
    } finally {
      await app.close();
    }
  });
});
