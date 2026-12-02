import { ConfigService } from '@nestjs/config';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CronLockService } from '../src/prisma/cron-lock.service';
import { TEST_DATABASE_URL } from './env';
import type { TestApp } from './helpers';
import { createTestApp } from './helpers';

/** A promise you settle from outside, to hold a job open while the test looks around. */
function gate(): { wait: Promise<void>; open: () => void } {
  const box = { open: (): void => undefined };
  const wait = new Promise<void>((resolve) => {
    box.open = resolve;
  });
  return {
    wait,
    open: () => {
      box.open();
    },
  };
}

/** A job that does nothing. */
const noop = (): Promise<void> => Promise.resolve();

describe('cron locks (PostgreSQL advisory locks)', () => {
  let t: TestApp;
  let locks: CronLockService;
  /** A second copy with its own connections: what another process (API or worker) would have. */
  let other: CronLockService;

  beforeAll(async () => {
    t = await createTestApp();
    locks = t.app.get(CronLockService);
    other = new CronLockService(new ConfigService({ DATABASE_URL: TEST_DATABASE_URL }));
  });
  afterAll(async () => {
    await other.onModuleDestroy();
    await t.app.close();
  });

  it('skips a job while another process runs it, and runs it again afterwards', async () => {
    const hold = gate();
    let runs = 0;
    const first = locks.runExclusive('test-job', async () => {
      runs += 1;
      await hold.wait;
    });
    // Let the first one take the lock.
    await new Promise((resolve) => setTimeout(resolve, 300));

    expect(
      await other.runExclusive('test-job', () => {
        runs += 1;
        return Promise.resolve();
      }),
    ).toBe(false);
    expect(
      await locks.runExclusive('test-job', () => {
        runs += 1;
        return Promise.resolve();
      }),
    ).toBe(false);
    // A different job is not blocked.
    expect(await other.runExclusive('another-job', noop)).toBe(true);

    hold.open();
    expect(await first).toBe(true);
    expect(runs).toBe(1);
    expect(
      await other.runExclusive('test-job', () => {
        runs += 1;
        return Promise.resolve();
      }),
    ).toBe(true);
    expect(runs).toBe(2);
  });

  it('lets go of the lock when the job fails, and passes the error on', async () => {
    await expect(
      locks.runExclusive('failing-job', () => Promise.reject(new Error('boom'))),
    ).rejects.toThrow('boom');
    expect(await other.runExclusive('failing-job', noop)).toBe(true);
  });

  it('lets go of the lock when the process holding it dies', async () => {
    const dying = new CronLockService(new ConfigService({ DATABASE_URL: TEST_DATABASE_URL }));
    const hold = gate();
    const run = dying.runExclusive('crash-job', () => hold.wait).catch(() => false);
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(await other.runExclusive('crash-job', noop)).toBe(false);

    // The process "dies": its connections close while the job is still running.
    await dying.onModuleDestroy();
    hold.open();
    await run;

    expect(await other.runExclusive('crash-job', noop)).toBe(true);
  });

  it('keeps the lock for as long as the job runs, past many connection checks', async () => {
    const slow = new CronLockService(new ConfigService({ DATABASE_URL: TEST_DATABASE_URL }));
    slow.heartbeatMs = 50;
    const hold = gate();
    const seen: { aborted: boolean }[] = [];
    const run = slow.runExclusive('long-job', async (signal) => {
      await hold.wait;
      seen.push({ aborted: signal.aborted });
    });
    for (let i = 0; i < 4; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 150));
      expect(await other.runExclusive('long-job', noop)).toBe(false);
    }
    hold.open();
    expect(await run).toBe(true);
    expect(seen).toEqual([{ aborted: false }]);
    expect(await other.runExclusive('long-job', noop)).toBe(true);
    await slow.onModuleDestroy();
  });

  it('tells the job when its lock was lost with its connection, so it can stop', async () => {
    const fragile = new CronLockService(new ConfigService({ DATABASE_URL: TEST_DATABASE_URL }));
    fragile.heartbeatMs = 50;
    const hold = gate();
    const state = { aborted: false };
    const run = fragile.runExclusive('lost-job', async (signal) => {
      signal.addEventListener('abort', () => {
        state.aborted = true;
        hold.open();
      });
      await hold.wait;
    });
    await new Promise((resolve) => setTimeout(resolve, 300));
    // The database ends the connection that holds the lock (a restart, a network cut).
    await t.prisma.$executeRaw`
      SELECT pg_terminate_backend(pid) FROM pg_locks
      WHERE locktype = 'advisory' AND granted AND objsubid = 1
        AND objid::bigint = (hashtext('jobsearch:lost-job')::bigint & 4294967295)`;

    // The job hears about it, ends, and the run still counts as run (it did run).
    expect(await run).toBe(true);
    expect(state.aborted).toBe(true);
    // PostgreSQL let go of the lock with the connection: the next tick can run it.
    expect(await other.runExclusive('lost-job', noop)).toBe(true);
    await fragile.onModuleDestroy();
  });
});
