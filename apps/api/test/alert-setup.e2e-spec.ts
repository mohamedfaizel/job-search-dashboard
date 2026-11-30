import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AlertSummaryService } from '../src/alert-jobs/alert-summary.service';
import { FitService } from '../src/insights/fit.service';
import type { TestApp } from './helpers';
import { createTestApp, resetDatabase, seedTestUsers } from './helpers';

const SETUP = `query ($searchId: Int!) { alertSetup(searchId: $searchId) { board name emails jobs url } }`;
const SUGGESTIONS = `query { watchSuggestions { companyId company board jobs } }`;
const WATCH = `mutation ($companyId: Int!) { watchCompany(companyId: $companyId) }`;
const DISMISS = `mutation ($companyId: Int!) { dismissWatchSuggestion(companyId: $companyId) }`;

interface Suggestion {
  companyId: number;
  company: string;
  board: string;
  jobs: number;
}

describe('Setting up and learning from job alerts', () => {
  let t: TestApp;
  let searchId: number;
  let zalando: number;
  let nordwind: number;
  let zalandoJobs: string[];

  beforeAll(async () => {
    t = await createTestApp();
    // Fit scores are put in by hand below.
    vi.spyOn(t.app.get(FitService), 'ensureFresh').mockResolvedValue();
  });
  afterAll(async () => {
    await t.app.close();
  });
  beforeEach(async () => {
    await resetDatabase(t.prisma);
    await seedTestUsers(t.prisma);
    await t.prisma.profile.create({ data: { userId: 1, alertJobs: true } });
    searchId = (
      await t.prisma.savedSearch.create({
        data: {
          userId: 1,
          name: 'Backend Berlin',
          titles: ['Backend Developer'],
          locations: ['Berlin'],
        },
      })
    ).id;
    zalando = (
      await t.prisma.company.create({ data: { name: 'Zalando SE', board: 'greenhouse:zalando' } })
    ).id;
    // Three alerts too, but no career page we can read.
    nordwind = (await t.prisma.company.create({ data: { name: 'Nordwind', board: '' } })).id;
    const acme = (await t.prisma.company.create({ data: { name: 'Acme', board: 'lever:acme' } }))
      .id;
    const alert = async (
      n: number,
      companyId: number,
      board: string,
      mailId: string,
      subject: string,
    ) =>
      (
        await t.prisma.job.create({
          data: {
            externalId: `mail:${board}:${String(n)}`,
            source: 'EMAIL_ALERT',
            provider: board,
            title: `Backend Developer ${String(n)}`,
            companyId,
            url: `https://example.com/${String(n)}`,
            postedAt: new Date(),
            raw: { alert: { board, mailId, url: 'x', subject, truncated: false } },
            listedFor: { create: { userId: 1 } },
          },
        })
      ).id;
    const mine = 'Backend Developer in Berlin';
    zalandoJobs = [
      await alert(1, zalando, 'stepstone', 'm1', mine),
      await alert(2, zalando, 'stepstone', 'm1', mine),
      await alert(3, zalando, 'linkedin', 'm2', `5 new jobs for "${mine}"`),
    ];
    for (const n of [4, 5, 6]) await alert(n, nordwind, 'indeed', 'm3', 'Data Analyst');
    for (const n of [7, 8]) await alert(n, acme, 'xing', 'm4', mine);
  });

  const suggestions = async () =>
    (await t.gql<{ watchSuggestions: Suggestion[] }>(SUGGESTIONS)).data!.watchSuggestions;

  it("shows each board's alert for a saved search, with a link filled in from it", async () => {
    const { data } = await t.gql<{ alertSetup: Record<string, unknown>[] }>(SETUP, { searchId });
    expect(data!.alertSetup).toEqual([
      {
        board: 'stepstone',
        name: 'StepStone',
        emails: 1,
        jobs: 2,
        url: 'https://www.stepstone.de/jobs/backend-developer/in-berlin',
      },
      {
        board: 'linkedin',
        name: 'LinkedIn',
        emails: 1,
        jobs: 1,
        url: 'https://www.linkedin.com/jobs/search/?keywords=Backend+Developer&location=Berlin',
      },
      // The Indeed alert is for another title, so this search has none.
      {
        board: 'indeed',
        name: 'Indeed',
        emails: 0,
        jobs: 0,
        url: 'https://de.indeed.com/jobs?q=Backend+Developer&l=Berlin',
      },
      {
        board: 'xing',
        name: 'XING',
        emails: 1,
        jobs: 2,
        url: 'https://www.xing.com/jobs/search?keywords=Backend+Developer&location=Berlin',
      },
    ]);
    const other = await t.asUser(SETUP, { searchId });
    expect(other.errors?.[0]?.extensions?.['apiCode']).toBe('SAVED_SEARCH_NOT_FOUND');
  });

  it('suggests a company after 3 alerts when its career page can be read', async () => {
    expect(await suggestions()).toEqual([
      { companyId: zalando, company: 'Zalando SE', board: 'greenhouse:zalando', jobs: 3 },
    ]);
    const other = await t.asUser<{ watchSuggestions: Suggestion[] }>(SUGGESTIONS);
    expect(other.data!.watchSuggestions).toEqual([]);
  });

  it("watches the page in the alert's saved search, at 0 credits", async () => {
    await t.prisma.savedSearch.create({
      data: { userId: 1, name: 'Data', titles: ['Data Analyst'] },
    });
    const { data } = await t.gql<{ watchCompany: string }>(WATCH, { companyId: zalando });
    expect(data!.watchCompany).toBe('Backend Berlin');
    const search = await t.prisma.savedSearch.findUniqueOrThrow({ where: { id: searchId } });
    expect(search).toMatchObject({
      source: 'JOBHUNTER',
      boards: ['greenhouse:zalando'],
      extraSources: ['COMPANY_BOARDS'],
    });
    expect(await suggestions()).toEqual([]);
    // Twice is fine: the page isn't added again.
    await t.gql(WATCH, { companyId: zalando });
    const again = await t.prisma.savedSearch.findUniqueOrThrow({ where: { id: searchId } });
    expect(again.boards).toEqual(['greenhouse:zalando']);
    expect(again.extraSources).toEqual(['COMPANY_BOARDS']);

    const none = await t.gql(WATCH, { companyId: nordwind });
    expect(none.errors?.[0]?.extensions?.['apiCode']).toBe('NO_CAREER_PAGE');
    const noSearch = await t.asUser(WATCH, { companyId: zalando });
    expect(noSearch.errors?.[0]?.extensions?.['apiCode']).toBe('NO_SAVED_SEARCH');
  });

  it('never suggests a company again after "No thanks"', async () => {
    await t.gql(DISMISS, { companyId: zalando });
    expect(await suggestions()).toEqual([]);
    const profile = await t.prisma.profile.findUniqueOrThrow({ where: { userId: 1 } });
    expect(profile.watchSuggestionsOff).toEqual(['greenhouse:zalando']);
  });

  it('sends one summary at 8:00 with the best Fits and a company to watch', async () => {
    const [best, ok] = zalandoJobs as [string, string];
    await t.prisma.jobFit.createMany({
      data: [
        { userId: 1, jobId: best, score: 91 },
        { userId: 1, jobId: ok, score: 70 },
      ],
    });
    await t.prisma.profile.update({
      where: { userId: 1 },
      data: {
        alertDigest: {
          mails: 6,
          jobs: 18,
          completed: 11,
          already: 3,
          skipped: 4,
          jobIds: [best, ok],
        },
      },
    });
    await t.app.get(AlertSummaryService).sendEveryone();
    const { data } = await t.gql<{ notifications: { items: Record<string, unknown>[] } }>(
      `query { notifications { items { kind count mails kept hidden fitMin
        jobs { id fit } alerts { already good chrome watch { companyId company jobs } } } } }`,
    );
    expect(data!.notifications.items).toEqual([
      {
        kind: 'ALERT_JOBS',
        count: 18,
        mails: 6,
        kept: 11,
        hidden: 4,
        fitMin: 90,
        jobs: [{ id: best, fit: 91 }],
        alerts: {
          already: 3,
          good: 1,
          chrome: 0,
          watch: { companyId: zalando, company: 'Zalando SE', jobs: 3 },
        },
      },
    ]);
    const profile = await t.prisma.profile.findUniqueOrThrow({ where: { userId: 1 } });
    expect(profile.alertDigest).toBeNull();
    // Nothing new since: no second note.
    await t.app.get(AlertSummaryService).sendEveryone();
    expect(await t.prisma.notification.count()).toBe(1);
  });
});
