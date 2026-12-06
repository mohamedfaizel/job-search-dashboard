import type { MockInstance } from 'vitest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Prisma } from '../src/generated/prisma/client';
import { PageError } from '../src/job-page/safe-fetch';
import { JobRunnerService } from '../src/outbox/job-runner.service';
import { ROBOTS_FAILURE_CACHE_MS } from '../src/people/company-site.service';
import { parseRobots } from '../src/people/robots';
import { SiteReader } from '../src/people/site-reader.service';
import type { TestApp } from './helpers';
import { createTestApp, resetDatabase, seedTestUsers } from './helpers';

const FIND = `mutation ($jobId: ID!) { findPeople(jobId: $jobId) { jobId } }`;
const PEOPLE = `query ($jobId: ID!) { jobPeople(jobId: $jobId) {
  companyName website websiteIsYours websiteFound
  search { status error pages { source url found skipped } }
  contacts { name title email roleKind roleRelevance evidenceConfidence
    evidence { source url } emailChecks { state url } } } }`;
const SET_SITE = `mutation ($jobId: ID!, $website: String!) {
  setCompanyWebsite(jobId: $jobId, website: $website) { website websiteIsYours } }`;

interface People {
  jobPeople: {
    companyName: string;
    website: string | null;
    websiteIsYours: boolean;
    websiteFound: boolean;
    search: {
      status: string;
      error: string | null;
      pages: { source: string; url: string; found: number; skipped: string | null }[];
    } | null;
    contacts: {
      name: string;
      title: string | null;
      email: string | null;
      roleKind: string;
      roleRelevance: string;
      evidenceConfidence: string;
      evidence: { source: string; url: string }[];
      emailChecks: { state: string; url: string }[];
    }[];
  };
}

type Code = { errors?: { extensions?: Record<string, unknown> }[] };
const codeOf = (res: Code) => res.errors?.[0]?.extensions?.['apiCode'];

const HOME = `<a href="/impressum">Impressum</a><a href="/team">Team</a><a href="/karriere">Karriere</a>`;
const SITE: Record<string, string> = {
  'https://acme.de/': HOME,
  'https://acme.de/impressum': '<p>Geschäftsführer: Max Muster</p>',
  'https://acme.de/team':
    '<h3>Anna Schmidt</h3><p>Head of Engineering</p><p>anna.schmidt@acme.de</p>',
  'https://acme.de/karriere': '<p>Dein Kontakt: Tom Weber, Senior Recruiter</p>',
};

describe('People Intelligence › company pages', () => {
  let t: TestApp;
  let reader: SiteReader;
  let pages: Record<string, string>;
  let robots: string | null;
  /** robots.txt of other sites a page redirects to, by origin. */
  let otherRobots: Record<string, string | null>;
  /** Pages that answer with a redirect, and where to. */
  let redirects: Record<string, string>;
  let fetched: string[];
  let pauses: number;
  let companyId: number;
  let robotsSpy: MockInstance<SiteReader['robots']>;

  beforeAll(async () => {
    t = await createTestApp();
    reader = t.app.get(SiteReader);
    // The web is replaced by the tables above: no test opens a real site.
    robotsSpy = vi.spyOn(reader, 'robots').mockImplementation((origin: string) => {
      const text = origin in otherRobots ? otherRobots[origin] : robots;
      return Promise.resolve(text === null || text === undefined ? null : parseRobots(text));
    });
    // Like safe-fetch: a redirect asks `beforeRedirect` first, and reads nothing when it says no.
    vi.spyOn(reader, 'page').mockImplementation(
      async (url: string, beforeRedirect?: (next: URL) => Promise<void>) => {
        let target = url;
        const to = redirects[url];
        if (to) {
          await beforeRedirect?.(new URL(to));
          target = to;
        }
        fetched.push(target);
        const html = pages[target];
        if (html === undefined) throw new PageError('PAGE_UNREACHABLE', 404);
        return { html, url: target };
      },
    );
    vi.spyOn(reader, 'mx').mockImplementation((domain: string) =>
      Promise.resolve(domain === 'acme.de'),
    );
    vi.spyOn(reader, 'pause').mockImplementation(() => {
      pauses++;
      return Promise.resolve();
    });
  });
  afterAll(async () => {
    vi.restoreAllMocks();
    await t.app.close();
  });
  beforeEach(async () => {
    await resetDatabase(t.prisma);
    await seedTestUsers(t.prisma);
    companyId = (await t.prisma.company.create({ data: { name: 'Acme GmbH' } })).id;
    pages = { ...SITE };
    robots = '';
    otherRobots = {};
    redirects = {};
    fetched = [];
    pauses = 0;
  });

  // No job link by default, so these tests read only the company pages (job pages: own tests).
  const job = async (
    description: string | null = null,
    userId = 1,
    n = 1,
    url: string | null = null,
    raw?: Prisma.InputJsonValue,
  ) => {
    const row = await t.prisma.job.create({
      data: {
        source: 'MANUAL',
        title: `Developer ${n}`,
        companyId,
        url,
        ...(raw ? { raw } : {}),
        postedAt: new Date(),
        description,
      },
    });
    await t.prisma.userJob.create({ data: { userId, jobId: row.id } });
    return row.id;
  };

  const search = async (jobId: string) => {
    expect((await t.gql(FIND, { jobId })).errors).toBeUndefined();
    await t.app.get(JobRunnerService).drain();
    return (await t.gql<People>(PEOPLE, { jobId })).data!.jobPeople;
  };

  it('reads the website you typed: Impressum, team and career pages, ranked by role', async () => {
    const jobId = await job('Kontakt: Lena Weber, Recruiterin');
    const set = await t.gql<{ setCompanyWebsite: { website: string } }>(SET_SITE, {
      jobId,
      website: 'acme.de/some/page',
    });
    expect(set.data?.setCompanyWebsite).toEqual({
      website: 'https://acme.de',
      websiteIsYours: true,
    });

    const people = await search(jobId);

    expect(people.contacts.map((c) => [c.name, c.roleKind, c.roleRelevance])).toEqual([
      ['Lena Weber', 'JOB_AD', 'HIGH'],
      ['Anna Schmidt', 'HIRING_LEAD', 'HIGH'],
      ['Tom Weber', 'RECRUITER', 'MEDIUM'],
      ['Max Muster', 'LEGAL', 'LOW'],
    ]);
    const anna = people.contacts[1];
    expect(anna).toMatchObject({
      title: 'Head of Engineering',
      email: 'anna.schmidt@acme.de',
      evidence: [{ source: 'TEAM_PAGE', url: 'https://acme.de/team' }],
    });
    expect(anna?.emailChecks.map((c) => c.state).sort()).toEqual(['MX_FOUND', 'PUBLISHED']);
    expect(people.search?.status).toBe('DONE');
    expect(people.search?.pages.map((p) => [p.source, p.found])).toEqual([
      ['JOB_AD', 1],
      ['HOME', 0],
      ['IMPRESSUM', 1],
      ['TEAM_PAGE', 1],
      ['CAREER_PAGE', 1],
    ]);
    expect(pauses).toBe(3);

    // The shared rows hold no people: the company is unchanged, the site row has links only.
    expect(await t.prisma.company.findUnique({ where: { id: companyId } })).toMatchObject({
      domain: null,
    });
    const site = JSON.stringify(await t.prisma.companySite.findMany());
    expect(site).toContain('https://acme.de/team');
    expect(site).not.toContain('Schmidt');
  });

  it('obeys robots.txt, page by page and for the whole site', async () => {
    await t.prisma.company.update({ where: { id: companyId }, data: { domain: 'acme.de' } });
    robots = 'User-agent: *\nDisallow: /team\n';
    const people = await search(await job());

    expect(people).toMatchObject({ website: 'https://acme.de', websiteIsYours: false });
    expect(fetched).not.toContain('https://acme.de/team');
    expect(people.search?.pages).toContainEqual({
      source: 'TEAM_PAGE',
      url: 'https://acme.de/team',
      found: 0,
      skipped: 'ROBOTS',
    });

    await t.prisma.companySite.deleteMany();
    robots = 'User-agent: JobSearchHunter\nDisallow: /\n';
    fetched = [];
    await search(await job(null, 1, 2));
    expect(fetched).toEqual([]);
  });

  it('reads nothing when robots.txt cannot be read, and says so', async () => {
    await t.prisma.company.update({ where: { id: companyId }, data: { domain: 'acme.de' } });
    robots = null;
    const people = await search(await job());

    expect(fetched).toEqual([]);
    expect(people.search).toMatchObject({ status: 'PARTIAL' });
    expect(people.contacts).toEqual([]);
  });

  it('remembers "robots.txt could not be read" for one hour only (L4)', async () => {
    await t.prisma.company.update({ where: { id: companyId }, data: { domain: 'acme.de' } });
    robots = null;
    await search(await job());
    const failed = await t.prisma.companySite.findUniqueOrThrow({ where: { host: 'acme.de' } });
    expect(failed.robotsOk).toBe(false);

    // Within the hour: not asked again, nothing read.
    robots = '';
    await t.prisma.companySite.update({
      where: { host: 'acme.de' },
      data: { checkedAt: new Date(Date.now() - (ROBOTS_FAILURE_CACHE_MS - 60_000)) },
    });
    let calls = robotsSpy.mock.calls.length;
    await search(await job(null, 1, 2));
    expect(robotsSpy.mock.calls.length).toBe(calls);
    expect(fetched).toEqual([]);

    // After the hour: robots.txt is read again and the pages are read.
    await t.prisma.companySite.update({
      where: { host: 'acme.de' },
      data: { checkedAt: new Date(Date.now() - (ROBOTS_FAILURE_CACHE_MS + 60_000)) },
    });
    calls = robotsSpy.mock.calls.length;
    const people = await search(await job(null, 1, 3));
    expect(robotsSpy.mock.calls.length).toBe(calls + 1);
    expect(fetched).toContain('https://acme.de/team');
    expect(people.contacts.map((c) => c.name)).toContain('Anna Schmidt');
    expect(
      (await t.prisma.companySite.findUniqueOrThrow({ where: { host: 'acme.de' } })).robotsOk,
    ).toBe(true);
  });

  it('keeps a site that was read fine for the full 7 days', async () => {
    await t.prisma.company.update({ where: { id: companyId }, data: { domain: 'acme.de' } });
    await search(await job());
    await t.prisma.companySite.update({
      where: { host: 'acme.de' },
      data: { checkedAt: new Date(Date.now() - 6 * 24 * 60 * 60 * 1000) },
    });
    const calls = robotsSpy.mock.calls.length;
    await search(await job(null, 1, 2));
    expect(robotsSpy.mock.calls.length).toBe(calls);
  });

  it('reads at most 6 pages, and remembers the site for the next search', async () => {
    await t.prisma.company.update({ where: { id: companyId }, data: { domain: 'acme.de' } });
    pages['https://acme.de/'] = [
      '/impressum',
      '/team',
      '/about',
      '/management',
      '/karriere',
      '/jobs',
      '/careers',
    ]
      .map((path) => `<a href="${path}">x</a>`)
      .join('');
    await search(await job());
    expect(fetched.length).toBe(6);

    fetched = [];
    const robotsCalls = robotsSpy.mock.calls.length;
    await search(await job(null, 1, 2));
    expect(robotsSpy.mock.calls.length).toBe(robotsCalls);
    expect(fetched).not.toContain('https://acme.de/');
  });

  it('says when a linked page is not there, without failing the search', async () => {
    await t.prisma.company.update({ where: { id: companyId }, data: { domain: 'acme.de' } });
    delete pages['https://acme.de/karriere'];
    const people = await search(await job());
    expect(people.search?.status).toBe('DONE');
    expect(people.search?.pages).toContainEqual(
      expect.objectContaining({ source: 'CAREER_PAGE', skipped: 'NOT_FOUND' }),
    );
  });

  it('merges the ad contact and the team page on the same email: two sources, high evidence', async () => {
    await t.prisma.company.update({ where: { id: companyId }, data: { domain: 'acme.de' } });
    const people = await search(await job('Ansprechpartnerin: Anna Schmidt\nanna.schmidt@acme.de'));
    const anna = people.contacts.filter((c) => c.name === 'Anna Schmidt');
    expect(anna).toHaveLength(1);
    expect(anna[0]).toMatchObject({ roleKind: 'JOB_AD', evidenceConfidence: 'HIGH' });
    expect(anna[0]?.evidence.map((e) => e.source).sort()).toEqual(['JOB_AD', 'TEAM_PAGE']);
  });

  it('checks the website, keeps it per user, and removes it when emptied', async () => {
    const jobId = await job();
    expect(codeOf(await t.gql(SET_SITE, { jobId, website: 'http://localhost' }))).toBe(
      'WEBSITE_INVALID',
    );
    expect(codeOf(await t.gql(SET_SITE, { jobId, website: 'not a site' }))).toBe('WEBSITE_INVALID');
    await t.gql(
      `mutation { updateAppSettings(input: { peopleRollout: EVERYONE }) { peopleRollout } }`,
    );
    expect(codeOf(await t.asUser(SET_SITE, { jobId, website: 'acme.de' }))).toBe('JOB_NOT_FOUND');

    await t.gql(SET_SITE, { jobId, website: 'acme.de' });
    const cleared = await t.gql<{ setCompanyWebsite: { website: string | null } }>(SET_SITE, {
      jobId,
      website: '',
    });
    expect(cleared.data?.setCompanyWebsite.website).toBeNull();
    expect(await t.prisma.companyWebsite.count()).toBe(0);
  });

  it('says when there is no website to read', async () => {
    const people = await search(await job());
    expect(people.companyName).toBe('Acme GmbH');
    expect(people.website).toBeNull();
    expect(people.search?.pages).toContainEqual({
      source: 'WEBSITE',
      url: '',
      found: 0,
      skipped: 'NO_WEBSITE',
    });
    expect(fetched).toEqual([]);
  });

  it('checks the robots.txt of the site a page redirects to before reading it (M3)', async () => {
    const jobId = await job();
    await t.gql(SET_SITE, { jobId, website: 'acme.de' });
    redirects = {
      'https://acme.de/team': 'https://careers.other.example/team',
      'https://acme.de/karriere': 'https://jobs.allowed.example/karriere',
    };
    otherRobots = {
      'https://careers.other.example': 'User-agent: *\nDisallow: /',
      'https://jobs.allowed.example': '',
    };
    pages['https://jobs.allowed.example/karriere'] =
      '<p>Dein Kontakt: Tom Weber, Senior Recruiter</p>';
    pages['https://careers.other.example/team'] = '<h3>Never Read</h3><p>Head of Engineering</p>';

    const people = await search(jobId);

    expect(fetched).not.toContain('https://careers.other.example/team');
    expect(people.contacts.map((c) => c.name)).not.toContain('Never Read');
    expect(people.contacts.map((c) => c.name)).toContain('Tom Weber');
    expect(people.search?.pages).toContainEqual({
      source: 'TEAM_PAGE',
      url: 'https://careers.other.example/team',
      found: 0,
      skipped: 'ROBOTS',
    });
  });

  it('skips a redirect when the other site’s robots.txt cannot be read (M3)', async () => {
    const jobId = await job();
    await t.gql(SET_SITE, { jobId, website: 'acme.de' });
    redirects = { 'https://acme.de/team': 'https://down.example/team' };
    otherRobots = { 'https://down.example': null };
    pages['https://down.example/team'] = '<h3>Never Read</h3><p>Head of Engineering</p>';

    const people = await search(jobId);

    expect(fetched).not.toContain('https://down.example/team');
    expect(people.search?.pages.find((p) => p.source === 'TEAM_PAGE')?.skipped).toBe('ROBOTS');
  });

  it('obeys this site’s own robots.txt for a redirect inside the site (M3)', async () => {
    const jobId = await job();
    await t.gql(SET_SITE, { jobId, website: 'acme.de' });
    robots = 'User-agent: *\nDisallow: /intern/';
    redirects = { 'https://acme.de/team': 'https://acme.de/intern/team' };
    pages['https://acme.de/intern/team'] = '<h3>Never Read</h3><p>Head of Engineering</p>';

    await search(jobId);

    expect(fetched).not.toContain('https://acme.de/intern/team');
  });
  describe('the full job page', () => {
    const POSTING = (description: string, sameAs = 'https://www.acme.de') =>
      `<script type="application/ld+json">${JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'JobPosting',
        title: 'Developer',
        description,
        hiringOrganization: { '@type': 'Organization', name: 'Acme GmbH', sameAs },
      })}</script>`;
    const JOB_PAGE = 'https://acme.jobs.personio.de/job/1';
    const REJECT = `mutation ($jobId: ID!) { rejectFoundWebsite(jobId: $jobId) {
      website websiteFound websiteIsYours } }`;

    it('reads the contact box of the full ad, not the menu, with the page as proof', async () => {
      pages[JOB_PAGE] =
        `<nav><a href="/kontakt">Kontakt</a><p>Karriere Portal</p></nav>` +
        POSTING(
          '<p>Deine Aufgaben ...</p><p>Ihre Ansprechpartnerin: Julia Brandt, Recruiterin</p>',
        );
      const jobId = await job('Short text from the board', 1, 1, JOB_PAGE);

      const people = await search(jobId);

      expect(people.contacts.map((c) => [c.name, c.roleKind, c.roleRelevance])).toContainEqual([
        'Julia Brandt',
        'JOB_AD',
        'HIGH',
      ]);
      const julia = people.contacts.find((c) => c.name === 'Julia Brandt');
      expect(julia?.evidence).toEqual([{ source: 'JOB_AD', url: JOB_PAGE }]);
      expect(people.contacts.map((c) => c.name)).not.toContain('Karriere Portal');
      expect(people.search?.pages[1]).toEqual({
        source: 'JOB_PAGE',
        url: JOB_PAGE,
        found: 1,
        skipped: null,
      });
    });

    it('finds the website from the job page, reads it, and lets you confirm or reject it', async () => {
      pages[JOB_PAGE] = POSTING('<p>Wir freuen uns auf dich.</p>');
      const jobId = await job(null, 1, 1, JOB_PAGE);

      const found = await search(jobId);

      expect(found).toMatchObject({
        website: 'https://acme.de',
        websiteFound: true,
        websiteIsYours: false,
      });
      expect(found.contacts.map((c) => c.name)).toContain('Anna Schmidt');
      // Saved for this user only; the shared company is not changed.
      expect((await t.prisma.company.findUnique({ where: { id: companyId } }))?.domain).toBeNull();

      const rejected = await t.gql<{ rejectFoundWebsite: Record<string, unknown> }>(REJECT, {
        jobId,
      });
      expect(rejected.data?.rejectFoundWebsite).toEqual({
        website: null,
        websiteFound: false,
        websiteIsYours: false,
      });
      // Said wrong: the next search does not look for one again.
      const again = await search(jobId);
      expect(again.website).toBeNull();

      const confirmed = await t.gql<{ setCompanyWebsite: Record<string, unknown> }>(SET_SITE, {
        jobId,
        website: 'acme.de',
      });
      expect(confirmed.data?.setCompanyWebsite).toEqual({
        website: 'https://acme.de',
        websiteIsYours: true,
      });
      await t.gql(
        `mutation { updateAppSettings(input: { peopleRollout: EVERYONE }) { peopleRollout } }`,
      );
      expect(codeOf(await t.asUser(REJECT, { jobId }))).toBe('JOB_NOT_FOUND');
    });

    it('takes a website only when its name is the company name, and never a job system', async () => {
      pages[JOB_PAGE] =
        '<p>Ihr Kontakt: Personalabteilung</p><a href="https://www.personio.de">Personio</a>' +
        '<a href="https://other-shop.de">Partner</a><a href="https://karriere.acme-group.de/">Acme</a>';
      const jobId = await job(null, 1, 1, JOB_PAGE);
      const people = await search(jobId);
      expect(people.website).toBe('https://acme-group.de');
    });

    it('opens the employer page of an Arbeitsagentur job, and never a job board', async () => {
      pages['https://acme.de/stellen/42'] = POSTING('Kontakt: Peter Lang, Teamleiter IT');
      const ba = await job(null, 1, 1, 'https://www.arbeitsagentur.de/jobsuche/jobdetail/42', {
        externeUrl: 'https://acme.de/stellen/42',
      });
      const people = await search(ba);
      expect(people.contacts.map((c) => c.name)).toContain('Peter Lang');

      fetched = [];
      await search(await job(null, 1, 2, 'https://de.linkedin.com/jobs/view/1'));
      await search(await job(null, 1, 3, 'https://de.indeed.com/viewjob?jk=1'));
      expect(fetched.filter((u) => /linkedin|indeed|arbeitsagentur/.test(u))).toEqual([]);
    });

    it('obeys robots.txt for the job page', async () => {
      robots = 'User-agent: *\nDisallow: /job/';
      pages[JOB_PAGE] = POSTING('Kontakt: Julia Brandt, Recruiterin');
      const people = await search(await job(null, 1, 1, JOB_PAGE));
      expect(people.search?.pages[1]).toMatchObject({ source: 'JOB_PAGE', skipped: 'ROBOTS' });
      expect(fetched).not.toContain(JOB_PAGE);
    });
  });
});
