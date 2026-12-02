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
});
