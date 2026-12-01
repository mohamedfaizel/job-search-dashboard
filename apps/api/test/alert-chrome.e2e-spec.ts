import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AlertSummaryService } from '../src/alert-jobs/alert-summary.service';
import { chromeRef } from '../src/alert-jobs/chrome-reply';
import type { TestApp } from './helpers';
import { createTestApp, resetDatabase, seedTestUsers } from './helpers';

const JOBS = `query { chromeJobs { total batch { ref jobId url title company } } }`;

interface ChromeJobs {
  total: number;
  batch: { ref: string; jobId: string; url: string; title: string; company: string }[];
}

describe('alert jobs that need one click', () => {
  let t: TestApp;
  let ids: string[];

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.app.close();
  });
  beforeEach(async () => {
    await resetDatabase(t.prisma);
    await seedTestUsers(t.prisma);
    await t.prisma.profile.create({ data: { userId: 1, alertJobs: true } });
    const company = await t.prisma.company.create({ data: { name: 'Acme GmbH' } });
    ids = [];
    for (let i = 0; i < 12; i++) {
      const job = await t.prisma.job.create({
        data: {
          externalId: `mail:stepstone:${i}`,
          source: 'EMAIL_ALERT',
          provider: 'stepstone',
          title: `Developer ${i}`,
          companyId: company.id,
          url: `https://click.stepstone.de/${i}`,
          postedAt: new Date(),
          createdAt: new Date(Date.UTC(2026, 10, 1, i)),
          // Job 11 was not looked for in the free sources yet: not offered.
          raw: {
            alert: { board: 'stepstone', url: 'x', truncated: false },
            tries: i === 11 ? 0 : 1,
          },
          listedFor: { create: { userId: 1 } },
        },
      });
      ids.push(job.id);
    }
  });

  const jobs = async () => (await t.gql<{ chromeJobs: ChromeJobs }>(JOBS)).data!.chromeJobs;

  it('lists the link-only jobs, the first 10 oldest first', async () => {
    const list = await jobs();
    expect(list.total).toBe(11);
    expect(list.batch).toHaveLength(10);
    expect(list.batch[0]).toEqual({
      ref: chromeRef(ids[0]!),
      jobId: ids[0],
      url: 'https://click.stepstone.de/0',
      title: 'Developer 0',
      company: 'Acme GmbH',
    });
    // Another user sees none of them.
    const other = await t.asUser<{ chromeJobs: ChromeJobs }>(JOBS);
    expect(other.data!.chromeJobs.total).toBe(0);
  });

  it('reminds at 8:00 when jobs need one click, unless you switched it off', async () => {
    const summary = t.app.get(AlertSummaryService);
    await summary.sendEveryone();
    const bell = await t.prisma.notification.findMany({ where: { userId: 1 } });
    expect(bell.map((n) => [n.kind, (n.data as { count: number }).count])).toEqual([
      ['CHROME_REMINDER', 11],
    ]);
    await t.gql(`mutation { setAlertChromeReminder(on: false) }`);
    await summary.sendEveryone();
    expect(await t.prisma.notification.count({ where: { userId: 1 } })).toBe(1);
  });
});
