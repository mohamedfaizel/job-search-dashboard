import { ConfigService } from '@nestjs/config';
import type { MockInstance } from 'vitest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AlertJobsService } from '../src/alert-jobs/alert-jobs.service';
import { AlertSummaryService } from '../src/alert-jobs/alert-summary.service';
import { ArbeitnowSyncService } from '../src/arbeitnow/arbeitnow-sync.service';
import { ArbeitsagenturClient } from '../src/arbeitsagentur/arbeitsagentur.client';
import { CompanyBoardsClient } from '../src/company-boards/company-boards.client';
import type { BoardPosting, BoardRef } from '../src/company-boards/company-boards.types';
import type { AlertMailMessage } from '../src/gmail/gmail.client';
import { GmailClient } from '../src/gmail/gmail.client';
import { encryptToken, tokenKey } from '../src/gmail/token-crypto';
import type { TestApp } from './helpers';
import { createTestApp, resetDatabase, seedTestUsers } from './helpers';

const KEY = 'test-gmail-key';

const SETTINGS = `query { alertJobs { on skipped senders { board name on jobs } } }`;
const SET_ON = `mutation ($on: Boolean!) { setAlertJobs(on: $on) }`;
const SET_SENDER = `mutation ($board: String!, $on: Boolean!) { setAlertSender(board: $board, on: $on) }`;
const CHECK = `mutation { checkAlertEmails { mails added completed skipped warnings } }`;

// A made-up LinkedIn alert in its plain text layout. Never real mail.
const LINKEDIN = `Your job alert for frontend developer

Frontend Developer
Acme Labs
Berlin, Germany
View job: https://www.linkedin.com/comm/jobs/view/111/

Senior React Engineer
Nordwind GmbH
Hamburg, Germany
View job: https://www.linkedin.com/comm/jobs/view/222/

Unsubscribe: https://www.linkedin.com/comm/psettings/email-unsubscribe
`;

const posting = (over: Partial<BoardPosting> = {}): BoardPosting => ({
  id: 'gh-1',
  title: 'Frontend Developer',
  url: 'https://boards.greenhouse.io/acmelabs/jobs/1',
  company: null,
  location: 'Berlin',
  remote: null,
  postedAt: new Date(),
  employmentType: 'full-time',
  department: 'Engineering',
  description: 'We build web apps with React and TypeScript. Our team speaks English.',
  raw: {},
  ...over,
});

interface Run {
  mails: number;
  added: number;
  completed: number;
  skipped: number;
  warnings: string[];
}

describe('Jobs from job alert emails', () => {
  let t: TestApp;
  let mails: AlertMailMessage[];
  let alertMail: MockInstance<GmailClient['alertMail']>;
  let boards: MockInstance<CompanyBoardsClient['postings']>;
  let acme: BoardPosting[];

  beforeAll(async () => {
    t = await createTestApp({
      GOOGLE_CLIENT_ID: 'client-id',
      GOOGLE_CLIENT_SECRET: 'client-secret',
      GMAIL_TOKEN_KEY: KEY,
    });
    const client = t.app.get(GmailClient);
    vi.spyOn(client, 'accessToken').mockResolvedValue('access');
    alertMail = vi.spyOn(client, 'alertMail').mockImplementation(() => Promise.resolve(mails));
    // Acme Labs has a Greenhouse page; no other company has one anywhere.
    boards = vi
      .spyOn(t.app.get(CompanyBoardsClient), 'postings')
      .mockImplementation(({ ats, slug }: BoardRef) =>
        ats === 'greenhouse' && slug === 'acmelabs'
          ? Promise.resolve(acme)
          : Promise.reject(new Error('404')),
      );
    vi.spyOn(t.app.get(ArbeitsagenturClient), 'search').mockResolvedValue({
      stellenangebote: [],
    });
    vi.spyOn(t.app.get(ArbeitnowSyncService), 'page').mockResolvedValue({ data: [] });
  });
  afterAll(async () => {
    await t.app.close();
  });
  beforeEach(async () => {
    await resetDatabase(t.prisma);
    await seedTestUsers(t.prisma);
    await t.prisma.gmailAccount.create({
      data: {
        userId: 1,
        email: 'me@gmail.com',
        refreshToken: encryptToken('refresh', tokenKey(t.app.get(ConfigService))),
      },
    });
    acme = [posting()];
    mails = [
      {
        id: 'mail-1',
        from: 'LinkedIn Job Alerts <jobalerts-noreply@linkedin.com>',
        subject: 'Frontend Developer: Acme Labs and more',
        text: LINKEDIN,
        receivedAt: new Date(),
      },
    ];
    alertMail.mockClear();
    boards.mockClear();
  });

  async function check(): Promise<Run> {
    const { data, errors } = await t.gql<{ checkAlertEmails: Run }>(CHECK);
    expect(errors).toBeUndefined();
    return data!.checkAlertEmails;
  }

  const listed = () =>
    t.prisma.job.findMany({
      where: { listedFor: { some: { userId: 1 } } },
      orderBy: { title: 'asc' },
      include: { hiddenBy: true },
    });

  it('is off until you switch it on', async () => {
    const { data } = await t.gql<{ alertJobs: { on: boolean } }>(SETTINGS);
    expect(data!.alertJobs.on).toBe(false);
    expect(await check()).toMatchObject({ mails: 0, added: 0 });
    expect(alertMail).not.toHaveBeenCalled();
  });

  it('adds the jobs, completes the one a free source has, and tells you at 8:00', async () => {
    await t.gql(SET_ON, { on: true });
    expect(await check()).toEqual({ mails: 1, added: 2, completed: 1, skipped: 0, warnings: [] });
    // Only alert senders are asked for, and the first run looks back two weeks.
    const [, from, after] = alertMail.mock.calls[0]!;
    expect(from).toContain('jobalerts-noreply@linkedin.com');
    expect(Date.now() - after.getTime()).toBeGreaterThan(13 * 24 * 60 * 60 * 1000);

    const [frontend, react] = await listed();
    expect(frontend).toMatchObject({
      source: 'EMAIL_ALERT',
      provider: 'linkedin',
      title: 'Frontend Developer',
      url: 'https://boards.greenhouse.io/acmelabs/jobs/1',
      alsoOn: ['greenhouse'],
      language: 'en',
    });
    expect(frontend!.description).toContain('React and TypeScript');
    // Nordwind has no free source: it stays "link only", with the email's link.
    expect(react).toMatchObject({
      title: 'Senior React Engineer',
      description: null,
      url: 'https://www.linkedin.com/comm/jobs/view/222/',
    });
    // The career page found is kept on the company, and "none" too.
    const companies = await t.prisma.company.findMany({ orderBy: { name: 'asc' } });
    expect(companies.map((c) => [c.name, c.board])).toEqual([
      ['Acme Labs', 'greenhouse:acmelabs'],
      ['Nordwind GmbH', ''],
    ]);
    // No note per run: the counts wait for the 8:00 summary.
    expect(await t.prisma.notification.count()).toBe(0);
    await t.app.get(AlertSummaryService).sendEveryone();
    const bell = await t.prisma.notification.findMany({ where: { userId: 1 } });
    expect(bell.map((n) => n.kind)).toEqual(['ALERT_JOBS']);
    expect(bell[0]!.data).toMatchObject({
      count: 2,
      mails: 1,
      kept: 1,
      hidden: 0,
      // Nordwind's job still needs Claude in Chrome.
      alerts: { already: 0, good: 0, chrome: 1, watch: null },
    });
    // Sent once: the next morning only the Claude in Chrome reminder is left.
    await t.app.get(AlertSummaryService).sendEveryone();
    const next = await t.prisma.notification.findMany({ orderBy: { id: 'asc' } });
    expect(next.map((n) => n.kind)).toEqual(['ALERT_JOBS', 'CHROME_REMINDER']);
  });

  it('reads only new mail next time and never adds a job twice', async () => {
    await t.gql(SET_ON, { on: true });
    await check();
    const account = await t.prisma.gmailAccount.findFirstOrThrow();
    // Gmail may send an email again that holds a job we have (alerts overlap).
    const again = await check();
    expect(again).toMatchObject({ added: 0 });
    expect(await listed()).toHaveLength(2);
    expect(alertMail.mock.calls[1]![2]).toEqual(account.alertsCheckedAt);
    // The career page was read once; the next run had nothing left to look for.
    expect(boards.mock.calls.filter(([ref]) => ref.slug === 'acmelabs')).toHaveLength(1);
    // Both runs wait for one 8:00 summary; the second found only jobs you had.
    expect(await t.prisma.notification.count()).toBe(0);
    const profile = await t.prisma.profile.findUniqueOrThrow({ where: { userId: 1 } });
    expect(profile.alertDigest).toMatchObject({ mails: 2, jobs: 4, completed: 1, already: 2 });
  });

  it('skips jobs your saved searches skip, and asks for less German than the ad wants', async () => {
    await t.gql(SET_ON, { on: true });
    await t.prisma.savedSearch.create({
      data: { userId: 1, name: 'Web', titles: ['developer'], excludeTitles: ['Senior'] },
    });
    await t.prisma.profile.update({ where: { userId: 1 }, data: { languages: ['German A2'] } });
    acme = [posting({ description: 'Wir suchen Verstärkung. Deutschkenntnisse auf C1 Niveau.' })];
    expect(await check()).toMatchObject({ added: 2, completed: 1, skipped: 2 });
    const hidden = await t.prisma.hiddenJob.findMany({
      where: { userId: 1 },
      include: { job: true },
      orderBy: { reason: 'asc' },
    });
    expect(hidden.map((h) => [h.job.title, h.reason])).toEqual([
      ['Senior React Engineer', 'EXCLUDED_TITLE'],
      ['Frontend Developer', 'GERMAN_LEVEL'],
    ]);
    const { data } = await t.gql<{ alertJobs: { skipped: number } }>(SETTINGS);
    expect(data!.alertJobs.skipped).toBe(2);
  });

  it('skips by your "Jobs I never want" words for every search, and can leave German alone', async () => {
    const RULES = `query { skipRules { words skipGerman } }`;
    const SET_RULES = `mutation($input: SkipRulesInput!) { setSkipRules(input: $input) { words skipGerman } }`;
    expect((await t.gql<{ skipRules: unknown }>(RULES)).data!.skipRules).toEqual({
      words: [],
      skipGerman: true,
    });
    const saved = await t.gql<{ setSkipRules: unknown }>(SET_RULES, {
      input: { words: ['  Senior ', 'senior', 'Werkstudent', ''], skipGerman: false },
    });
    // Trimmed, lower case, each word once.
    expect(saved.data!.setSkipRules).toEqual({
      words: ['senior', 'werkstudent'],
      skipGerman: false,
    });
    const tooMany = await t.gql(SET_RULES, {
      input: { words: Array.from({ length: 101 }, (_, i) => `w${i}`), skipGerman: true },
    });
    expect(tooMany.errors).toBeDefined();

    await t.gql(SET_ON, { on: true });
    // No saved search at all: the never words still apply.
    await t.prisma.profile.update({ where: { userId: 1 }, data: { languages: ['German A2'] } });
    acme = [posting({ description: 'Wir suchen Verstärkung. Deutschkenntnisse auf C1 Niveau.' })];
    expect(await check()).toMatchObject({ added: 2, completed: 1, skipped: 1 });
    const hidden = await t.prisma.hiddenJob.findMany({
      where: { userId: 1 },
      include: { job: true },
    });
    expect(hidden.map((h) => [h.job.title, h.reason])).toEqual([
      ['Senior React Engineer', 'EXCLUDED_TITLE'],
    ]);
  });

  it('lists the career page job we already have instead of a copy', async () => {
    await t.gql(SET_ON, { on: true });
    const company = await t.prisma.company.create({ data: { name: 'Acme Labs' } });
    const own = await t.prisma.job.create({
      data: {
        externalId: 'greenhouse:acmelabs:gh-1',
        source: 'COMPANY_BOARD',
        provider: 'greenhouse',
        title: 'Frontend Developer (all genders)',
        companyId: company.id,
        postedAt: new Date(),
        city: 'Munich',
      },
    });
    await check();
    const jobs = await listed();
    expect(jobs.map((job) => job.title)).toEqual([
      'Frontend Developer (all genders)',
      'Senior React Engineer',
    ]);
    const merged = await t.prisma.job.findUniqueOrThrow({ where: { id: own.id } });
    expect(merged.alsoOn).toEqual(['linkedin']);
  });

  it('leaves a sender out when you switch it off, and lists the senders with counts', async () => {
    await t.gql(SET_ON, { on: true });
    await check();
    const { data } = await t.gql<{
      alertJobs: { senders: { board: string; on: boolean; jobs: number }[] };
    }>(SETTINGS);
    expect(data!.alertJobs.senders.find((s) => s.board === 'linkedin')).toEqual(
      expect.objectContaining({ on: true, jobs: 2 }),
    );
    await t.gql(SET_SENDER, { board: 'linkedin', on: false });
    alertMail.mockClear();
    await check();
    expect(alertMail.mock.calls[0]![1]).not.toContain('jobalerts-noreply@linkedin.com');
    const unknown = await t.gql(SET_SENDER, { board: 'nope', on: false });
    expect(unknown.errors?.[0]?.extensions?.['apiCode']).toBe('UNKNOWN_ALERT_SENDER');
  });

  it('removes skipped jobs after 60 days (your skipped-jobs days)', async () => {
    await t.gql(SET_ON, { on: true });
    await t.prisma.savedSearch.create({
      data: { userId: 1, name: 'Web', titles: ['developer'], excludeTitles: ['senior'] },
    });
    await check();
    await t.prisma.hiddenJob.updateMany({
      data: { hiddenAt: new Date(Date.now() - 61 * 24 * 60 * 60 * 1000) },
    });
    mails = [];
    await check();
    expect((await listed()).map((job) => job.title)).toEqual(['Frontend Developer']);
  });

  it('runs every hour for the users who switched it on', async () => {
    await t.gql(SET_ON, { on: true });
    await t.app.get(AlertJobsService).runEveryone();
    expect(await listed()).toHaveLength(2);
  });
});
