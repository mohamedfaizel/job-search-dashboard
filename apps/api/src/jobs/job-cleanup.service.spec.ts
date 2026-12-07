import { describe, expect, it, vi } from 'vitest';
import type { NotificationsService } from '../notifications/notifications.service';
import type { CronLockService } from '../prisma/cron-lock.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { FanOut, SchedulesService } from '../queue/schedules.service';
import { JOB_CLEANUP_FAN_OUT, JobCleanupService } from './job-cleanup.service';
import type { JobRemovalService } from './job-removal.service';

function make(runExclusive: CronLockService['runExclusive']) {
  const findMany = vi.fn().mockResolvedValue([{ id: 4 }, { id: 5 }]);
  const prisma = { user: { findMany } } as unknown as PrismaService;
  let fanOut: FanOut | undefined;
  const schedules = {
    fanOut: (def: FanOut) => {
      fanOut = def;
    },
  } as unknown as SchedulesService;
  const service = new JobCleanupService(
    prisma,
    { runExclusive } as CronLockService,
    {} as JobRemovalService,
    {} as NotificationsService,
    schedules,
  );
  return { service, fanOut: () => fanOut };
}

describe('JobCleanupService', () => {
  it('with BullMQ runs one job per user who has a clean-up on', async () => {
    const { service, fanOut } = make(vi.fn());
    const clean = vi.spyOn(service, 'cleanUser').mockResolvedValue(0);
    service.onModuleInit();

    const def = fanOut();
    expect(def?.kind).toBe(JOB_CLEANUP_FAN_OUT);
    expect(def?.cron).toBe('JobCleanupService.nightly');
    expect(await def?.users()).toEqual([4, 5]);
    await def?.run(4);
    expect(clean).toHaveBeenCalledWith(4);
  });

  it('one failing user does not stop the others, and a lost lock is only logged', async () => {
    const { service } = make(async (_name, work) => {
      await work(new AbortController().signal);
      return true;
    });
    const clean = vi
      .spyOn(service, 'cleanUser')
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValue(1);
    await service.nightly();
    expect(clean).toHaveBeenCalledTimes(2);

    const locked = make(() => Promise.reject(new Error('lock')));
    await expect(locked.service.nightly()).resolves.toBeUndefined();
  });
});
