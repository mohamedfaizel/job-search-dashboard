import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AlertSummaryService } from '../src/alert-jobs/alert-summary.service';
import { chromeRef } from '../src/alert-jobs/chrome-reply';
import type { TestApp } from './helpers';
import { createTestApp, resetDatabase, seedTestUsers } from './helpers';

const JOBS = `query { chromeJobs { total batch { ref jobId url title company } } }`;
const PASTE = `mutation ($reply: String!) {
  pasteChromeReply(reply: $reply) { completed closed blocked skipped ignored }
}`;

interface ChromeJobs {
  total: number;
  batch: { ref: string; jobId: string; url: string; title: string; company: string }[];
}

describe('Claude in Chrome for alert jobs', () => {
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
  const line = (i: number, extra: Record<string, unknown>) =>
    JSON.stringify({ ref: chromeRef(ids[i]!), ...extra });

  it('offers the link-only jobs in prompts of up to 10, oldest first', async () => {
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

  it('completes, closes and sets aside jobs from the pasted reply, then rings once', async () => {
    const reply = [
      '===START===',
      line(0, {
        status: 'open',
        title: 'Senior Developer 0',
        remote: 'hybrid',
        language: 'en',
        city: 'Köln',
        description: 'We build things. Visa sponsorship available.',
      }),
      line(1, { status: 'closed' }),
      line(2, { status: 'blocked' }),
      '{"ref":"js-unknown","status":"open","description":"x"}',
      '===END===',
    ].join('\n');
    const { data } = await t.gql<{ pasteChromeReply: Record<string, number> }>(PASTE, { reply });
    expect(data!.pasteChromeReply).toEqual({
      completed: 1,
      closed: 1,
      blocked: 1,
      skipped: 0,
      ignored: 1,
    });
    const [done, closed] = await Promise.all([
      t.prisma.job.findUniqueOrThrow({ where: { id: ids[0]! } }),
      t.prisma.job.findUniqueOrThrow({ where: { id: ids[1]! } }),
    ]);
    expect(done).toMatchObject({
      title: 'Senior Developer 0',
      workplace: 'HYBRID',
      language: 'en',
      city: 'Köln',
      description: 'We build things. Visa sponsorship available.',
    });
    expect(closed.postingStatus).toBe('expired');
    // The three answered jobs are done; the blocked one isn't offered again.
    const next = await jobs();
    expect(next.total).toBe(8);
    expect(next.batch.map((job) => job.jobId)).not.toContain(ids[2]);
    const bell = await t.prisma.notification.findMany({ where: { userId: 1 } });
    expect(bell.map((n) => [n.kind, (n.data as { count: number }).count])).toEqual([
      ['CHROME_DONE', 1],
    ]);
  });

  it('skips a job asking for more German than you have, and one with a skip word', async () => {
    await t.prisma.profile.update({ where: { userId: 1 }, data: { languages: ['German A2'] } });
    await t.prisma.savedSearch.create({
      data: { userId: 1, name: 'Web', titles: ['developer'], excludeTitles: ['werkstudent'] },
    });
    const reply = [
      line(0, { status: 'open', germanLevel: 'B2', description: 'Ad text' }),
      line(1, { status: 'open', title: 'Werkstudent Developer', description: 'Ad text' }),
      line(2, { status: 'open', germanLevel: 'A2', description: 'Ad text' }),
    ].join('\n');
    const { data } = await t.gql<{ pasteChromeReply: Record<string, number> }>(PASTE, { reply });
    expect(data!.pasteChromeReply).toMatchObject({ completed: 3, skipped: 2 });
    const hidden = await t.prisma.hiddenJob.findMany({ where: { userId: 1 } });
    expect(hidden.map((h) => [h.jobId, h.reason]).sort()).toEqual(
      [
        [ids[0], 'GERMAN_LEVEL'],
        [ids[1], 'EXCLUDED_TITLE'],
      ].sort(),
    );
  });

  it("ignores a reply for another user's jobs", async () => {
    const res = await t.asUser<{ pasteChromeReply: Record<string, number> }>(PASTE, {
      reply: line(0, { status: 'closed' }),
    });
    expect(res.data!.pasteChromeReply).toMatchObject({ closed: 0, ignored: 1 });
    const job = await t.prisma.job.findUniqueOrThrow({ where: { id: ids[0]! } });
    expect(job.postingStatus).toBe('active');
  });

  it('reminds at 8:00 when jobs need Claude in Chrome, unless you switched it off', async () => {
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
