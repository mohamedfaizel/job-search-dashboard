import type { DiscoveryService, MetadataScanner, Reflector } from '@nestjs/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { JobRunnerService } from '../outbox/job-runner.service';
import type { OutboxService } from '../outbox/outbox.service';
import type { JobHandler } from '../outbox/outbox.types';
import type { QueueRegistry } from './queue-registry.service';
import { SchedulesService } from './schedules.service';

class Reports {
  readonly label = 'not a method';
  weekly = vi.fn(() => Promise.resolve());
  helper(): void {
    // No @Cron: not a timer.
  }
}

function setup() {
  const reports = new Reports();
  const crons = new Map<unknown, unknown>([
    [reports.weekly, { cronTime: '0 8 * * 1', timeZone: 'Europe/Berlin' }],
  ]);
  const system = {
    upsertJobScheduler: vi.fn(() => Promise.resolve()),
    getJobSchedulers: vi.fn(() =>
      Promise.resolve([{ key: 'Reports.weekly' }, { key: 'Gone.task' }, { key: '' }]),
    ),
    removeJobScheduler: vi.fn(() => Promise.resolve(true)),
  };
  const handlers = new Map<string, JobHandler>();
  const enqueue = vi.fn(() => Promise.resolve());
  const service = new SchedulesService(
    {
      getProviders: () => [{ instance: null }, { instance: 'text' }, { instance: reports }],
    } as unknown as DiscoveryService,
    {
      getAllMethodNames: () => ['weekly', 'helper', 'label'],
    } as unknown as MetadataScanner,
    { get: (_key: string, fn: unknown) => crons.get(fn) } as unknown as Reflector,
    { queue: () => system } as unknown as QueueRegistry,
    { enqueue } as unknown as OutboxService,
    {
      register: (kind: string, handler: JobHandler) => handlers.set(kind, handler),
    } as unknown as JobRunnerService,
  );
  return { service, reports, system, handlers, enqueue };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('SchedulesService', () => {
  it('finds each @Cron method, with its time zone', () => {
    const { service } = setup();
    const timers = service.timers();
    expect(timers.map(({ name, pattern, timeZone }) => ({ name, pattern, timeZone }))).toEqual([
      { name: 'Reports.weekly', pattern: '0 8 * * 1', timeZone: 'Europe/Berlin' },
    ]);
  });

  it('installs one scheduler per timer and removes ones whose timer is gone', async () => {
    const { service, system } = setup();
    await service.upsertAll();
    expect(system.upsertJobScheduler).toHaveBeenCalledWith(
      'Reports.weekly',
      { pattern: '0 8 * * 1', tz: 'Europe/Berlin' },
      expect.objectContaining({ data: { target: 'Reports.weekly' } }),
    );
    expect(system.removeJobScheduler).toHaveBeenCalledTimes(1);
    expect(system.removeJobScheduler).toHaveBeenCalledWith('Gone.task');
  });

  it('runs a timer on its tick, and a failing one only logs', async () => {
    const { service, reports } = setup();
    await service.upsertAll();
    await service.fire('Reports.weekly', Date.now());
    expect(reports.weekly).toHaveBeenCalledTimes(1);
    reports.weekly.mockRejectedValueOnce(new Error('down'));
    await expect(service.fire('Reports.weekly', Date.now())).resolves.toBeUndefined();
    // A tick for a timer this process doesn't have does nothing.
    await expect(service.fire('Unknown.task', Date.now())).resolves.toBeUndefined();
  });

  it('queues one job per user for a fan-out, with a key per period', async () => {
    const { service, handlers, enqueue } = setup();
    const run = vi.fn(() => Promise.resolve());
    service.fanOut({
      cron: 'Mail.syncEveryone',
      kind: 'fan-out:mail',
      users: () => Promise.resolve([4, 7]),
      run,
    });
    await service.fire('Mail.syncEveryone', Date.UTC(2026, 11, 7, 9, 0, 30));
    expect(enqueue.mock.calls).toEqual([
      [
        {
          kind: 'fan-out:mail',
          userId: 4,
          dedupeKey: 'fan-out:mail:4:2026-12-07T09:00',
          priority: 10,
        },
      ],
      [
        {
          kind: 'fan-out:mail',
          userId: 7,
          dedupeKey: 'fan-out:mail:7:2026-12-07T09:00',
          priority: 10,
        },
      ],
    ]);
    // The per-user job runs one user's part; a row without a user does nothing.
    const handler = handlers.get('fan-out:mail')!;
    await handler.run({ userId: 4 } as never, {} as never);
    await handler.run({ userId: null } as never, {} as never);
    expect(run.mock.calls).toEqual([[4]]);
  });

  it('refuses a fan-out kind outside the sync queue', () => {
    const { service } = setup();
    expect(() => {
      service.fanOut({
        cron: 'X.y',
        kind: 'mail',
        users: () => Promise.resolve([]),
        run: () => Promise.resolve(),
      });
    }).toThrow(/fan-out:/);
  });

  it('tries again every 30 seconds while Redis is down, and stops on shutdown', async () => {
    vi.useFakeTimers();
    const { service, system } = setup();
    system.upsertJobScheduler.mockRejectedValue(new Error('ECONNREFUSED'));
    service.onApplicationBootstrap();
    await vi.advanceTimersByTimeAsync(0);
    expect(system.upsertJobScheduler).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(system.upsertJobScheduler).toHaveBeenCalledTimes(2);
    // Shut down while waiting: no more tries.
    service.onModuleDestroy();
    await vi.advanceTimersByTimeAsync(90_000);
    expect(system.upsertJobScheduler).toHaveBeenCalledTimes(2);
  });

  it('stops trying when it fails during shutdown', async () => {
    vi.useFakeTimers();
    const { service, system } = setup();
    let fail: (error: Error) => void = () => undefined;
    system.upsertJobScheduler.mockReturnValueOnce(
      new Promise<void>((_resolve, reject) => {
        fail = reject;
      }),
    );
    service.onApplicationBootstrap();
    service.onModuleDestroy();
    fail(new Error('closed'));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(system.upsertJobScheduler).toHaveBeenCalledTimes(1);
  });

  it('installs nothing in an api process (RUN_MODE=api): workers own the timed tasks', async () => {
    const before = process.env['RUN_MODE'];
    process.env['RUN_MODE'] = 'api';
    try {
      const { service, system } = setup();
      service.onApplicationBootstrap();
      await Promise.resolve();
      expect(system.upsertJobScheduler).not.toHaveBeenCalled();
    } finally {
      if (before === undefined) delete process.env['RUN_MODE'];
      else process.env['RUN_MODE'] = before;
    }
  });
});
