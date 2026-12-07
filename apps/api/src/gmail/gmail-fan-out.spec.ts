import type { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import type { JobsService } from '../jobs/jobs.service';
import type { NotificationsService } from '../notifications/notifications.service';
import type { CronLockService } from '../prisma/cron-lock.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { FanOut, SchedulesService } from '../queue/schedules.service';
import type { GmailClient } from './gmail.client';
import { GMAIL_FAN_OUT, GmailService } from './gmail.service';

function setup(env: { enabled?: string; configured?: boolean } = {}) {
  let def: FanOut | undefined;
  const service = new GmailService(
    {
      gmailAccount: {
        findMany: () => Promise.resolve([{ userId: 3 }, { userId: 3 }, { userId: 8 }]),
      },
    } as unknown as PrismaService,
    {} as CronLockService,
    { configured: env.configured ?? true } as unknown as GmailClient,
    {} as JobsService,
    { get: () => env.enabled } as unknown as ConfigService,
    {} as NotificationsService,
    {
      fanOut: (d: FanOut) => {
        def = d;
      },
    } as unknown as SchedulesService,
  );
  service.onModuleInit();
  if (!def) throw new Error('no fan-out registered');
  return { service, def };
}

describe('Gmail hourly check with BullMQ', () => {
  it('runs one job per user who has Gmail connected', async () => {
    const { service, def } = setup();
    expect(def).toMatchObject({ cron: 'GmailService.syncEveryone', kind: GMAIL_FAN_OUT });
    expect(await def.users()).toEqual([3, 8]);
    const sync = vi.spyOn(service, 'syncUser').mockResolvedValue({} as never);
    await def.run(8);
    expect(sync).toHaveBeenCalledWith(8);
  });

  it('reads nobody when the check is switched off or Google is not set up', async () => {
    expect(await setup({ enabled: 'false' }).def.users()).toEqual([]);
    expect(await setup({ configured: false }).def.users()).toEqual([]);
  });
});
