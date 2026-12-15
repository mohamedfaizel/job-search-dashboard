import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { JobRunnerService } from '../src/outbox/job-runner.service';
import type { JobHandler } from '../src/outbox/outbox.types';
import { QueueRegistry } from '../src/queue/queue-registry.service';
import { QueueRecovery } from '../src/queue/recovery.service';
import { runQueueCommand } from '../src/queue-cli';
import type { TestApp } from './helpers';
import { createTestApp, flushTestRedis, resetDatabase, seedTestUsers } from './helpers';

const BULL = {
  RUN_MODE: 'worker',
  OUTBOX_POLL_MS: '50',
  QUEUE_PERMIT_WAIT_MS: '100',
};
const KIND = 'q-cut';
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** How often each row ran, over every app in this file. */
let runs: Map<number, number>;
const counting: JobHandler = {
  run: (job) => {
    runs.set(job.id, (runs.get(job.id) ?? 0) + 1);
    return Promise.resolve(undefined);
  },
};

function useHandler(t: TestApp, handler: JobHandler | null): void {
  const runner: { handlers: Map<string, JobHandler> } = Object(t.app.get(JobRunnerService));
  if (handler) runner.handlers.set(KIND, handler);
  else runner.handlers.delete(KIND);
}

describe('Filling BullMQ again from Postgres (queue:rebuild)', () => {
  let t: TestApp;
  let registry: QueueRegistry;

  beforeAll(async () => {
    t = await createTestApp(BULL);
    registry = t.app.get(QueueRegistry);
    useHandler(t, counting);
  });
  afterAll(async () => {
    await t.app.close();
    process.env['RUN_MODE'] = 'all';
  });
  beforeEach(async () => {
    await resetDatabase(t.prisma);
    await seedTestUsers(t.prisma);
    runs = new Map();
    registry.resume();
  });

  const row = (data: Record<string, unknown> = {}) =>
    t.prisma.backgroundJob.create({ data: { kind: KIND, userId: 2, runAt: new Date(), ...data } });
  const allDone = async (ids: number[]) => {
    await vi.waitFor(
      async () => {
        const rows = await t.prisma.backgroundJob.findMany({ where: { id: { in: ids } } });
        expect(rows.map((r) => r.status)).toEqual(ids.map(() => 'DONE'));
      },
      { timeout: 15_000, interval: 100 },
    );
    // A stray second delivery would show up within this time.
    await sleep(500);
  };

  it('recovery: waiting, delayed, expired and still-running jobs each run once', async () => {
    await registry.pause();
    const now = Date.now();
    const due = await row({ runAt: new Date(now - 1_000) });
    const delayed = await row({ runAt: new Date(now + 800) });
    const expired = await row({
      status: 'RUNNING',
      attempts: 1,
      lockedBy: 'stopped-worker',
      lockedUntil: new Date(now - 1_000),
    });
    // Its old worker still holds it; here that worker dies, so its lease runs out later.
    const live = await row({
      status: 'RUNNING',
      attempts: 1,
      lockedBy: 'stopped-worker',
      lockedUntil: new Date(now + 1_500),
    });

    const report = await t.app.get(QueueRecovery).republishAll();
    expect(report).toMatchObject({ expired: 1, stillRunning: 1 });
    expect(report.schedulers).toBeGreaterThan(0);
    expect(await t.prisma.backgroundJob.findUnique({ where: { id: live.id } })).toMatchObject({
      status: 'RUNNING',
    });
    registry.resume();
    await sleep(1_600);
    // The sweep puts the dead worker's job back; the relay publishes it.
    await t.app.get(JobRunnerService).sweep();
    const ids = [due.id, delayed.id, expired.id, live.id];
    await allDone(ids);
    expect(ids.map((id) => runs.get(id))).toEqual([1, 1, 1, 1]);
  });

  it('rebuild: after Redis lost everything, every unfinished job runs once and no finished one', async () => {
    await registry.pause();
    const waiting = [await row(), await row(), await row({ runAt: new Date(Date.now() + 300) })];
    const finished = await row({ status: 'DONE', publishedAt: new Date(), finishedAt: new Date() });
    await vi.waitFor(async () => {
      expect(
        await t.prisma.backgroundJob.count({ where: { status: 'QUEUED', publishedAt: null } }),
      ).toBe(0);
    });
    await flushTestRedis();
    expect(await registry.queue('system').getJobSchedulers()).toEqual([]);

    // The command a server owner runs, in its own app with no workers.
    const text = await runQueueCommand('rebuild');
    process.env['RUN_MODE'] = 'worker';
    expect(text).toMatch(/^rebuild: \d+ waiting jobs published/);
    expect((await registry.queue('system').getJobSchedulers()).length).toBeGreaterThan(0);

    registry.resume();
    const ids = waiting.map((w) => w.id);
    await allDone(ids);
    expect(ids.map((id) => runs.get(id))).toEqual([1, 1, 1]);
    expect(runs.has(finished.id)).toBe(false);
  });

  it('explains itself when run without a command', async () => {
    expect(await runQueueCommand(undefined)).toMatch(/^Usage: .*queue:rebuild/);
  });
});
