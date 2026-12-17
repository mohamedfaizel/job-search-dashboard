import type { MockInstance } from 'vitest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { JobRunnerService } from '../src/outbox/job-runner.service';
import type { HunterContact } from '../src/people/hunter.client';
import { HunterClient, HunterError } from '../src/people/hunter.client';
import { parseRobots } from '../src/people/robots';
import { SiteReader } from '../src/people/site-reader.service';
import { UsageService } from '../src/people/usage.service';
import type { TestApp } from './helpers';
import { createTestApp, resetDatabase, seedTestUsers } from './helpers';

const FIND = `mutation ($jobId: ID!) { findPeople(jobId: $jobId) { jobId } }`;
const PEOPLE = `query ($jobId: ID!) { jobPeople(jobId: $jobId) {
  search { status pages { source url found skipped } }
  contacts { name email roleKind evidenceConfidence
    evidence { source url quote quoteMatched } emailChecks { state url } } } }`;
const SAVE_KEY = `mutation ($value: String!) { saveApiKey(input: { kind: HUNTER, value: $value }) { kind } }`;
const HUNTER_NOW = `mutation ($jobId: ID!) { findPeopleWithHunter(jobId: $jobId) {
  search { status pages { source found skipped } } contacts { name } } }`;
const HUNTER_USAGE = `query { hunterSearchUsage { left limit } }`;
const TEST_KEY = `mutation { testApiKey(kind: HUNTER) { ok error } }`;

interface People {
  jobPeople: {
    search: {
      status: string;
      pages: { source: string; url: string; found: number; skipped: string | null }[];
    };
    contacts: {
      name: string;
      email: string | null;
      roleKind: string;
      evidenceConfidence: string;
      evidence: { source: string; url: string; quote: string; quoteMatched: boolean }[];
      emailChecks: { state: string; url: string }[];
    }[];
  };
}

const TOM: HunterContact = {
  name: 'Tom Keller',
  nameKey: 'tom keller',
  title: 'Head of Web Development',
  email: 'tom.keller@acme.de',
  roleKind: 'HIRING_LEAD',
  url: 'https://acme.de/blog/tom',
  quote:
    'Hunter.io: Tom Keller, Head of Web Development, tom.keller@acme.de · found on 2 public pages',
  quoteMatched: true,
  emailState: 'PROVIDER_VALID',
};

describe('People Intelligence › Hunter with your own key', () => {
  let t: TestApp;
  let companyId: number;
  let search: MockInstance<HunterClient['domainSearch']>;

  beforeAll(async () => {
    t = await createTestApp();
    // No real web and no real Hunter in tests.
    const reader = t.app.get(SiteReader);
    vi.spyOn(reader, 'mx').mockResolvedValue(null);
    vi.spyOn(reader, 'robots').mockResolvedValue(parseRobots(''));
    // Every company page is there, and names nobody.
    vi.spyOn(reader, 'page').mockImplementation((url: string) =>
      Promise.resolve({ html: '<p>Willkommen</p>', url }),
    );
    vi.spyOn(reader, 'pause').mockResolvedValue();
    search = vi.spyOn(t.app.get(HunterClient), 'domainSearch');
  });
  afterAll(async () => {
    vi.restoreAllMocks();
    await t.app.close();
  });
  beforeEach(async () => {
    await resetDatabase(t.prisma);
    await seedTestUsers(t.prisma);
    companyId = (await t.prisma.company.create({ data: { name: 'Acme GmbH' } })).id;
    search.mockReset();
    search.mockResolvedValue([TOM]);
  });

  const job = async (domain: string | null = null) => {
    if (domain) await t.prisma.company.update({ where: { id: companyId }, data: { domain } });
    const row = await t.prisma.job.create({
      data: { source: 'MANUAL', title: 'Frontend Developer', companyId, postedAt: new Date() },
    });
    await t.prisma.userJob.create({ data: { userId: 1, jobId: row.id } });
    return row.id;
  };
  const find = async (jobId: string) => {
    expect((await t.gql(FIND, { jobId })).errors).toBeUndefined();
    await t.app.get(JobRunnerService).drain();
    return (await t.gql<People>(PEOPLE, { jobId })).data!.jobPeople;
  };

  it('does nothing without your own Hunter key', async () => {
    const people = await find(await job('acme.de'));
    expect(search).not.toHaveBeenCalled();
    expect(people.search.pages.map((p) => p.source)).not.toContain('HUNTER');
  });

  it('asks Hunter by website with your key, and keeps its proof and checker result', async () => {
    await t.gql(SAVE_KEY, { value: 'hunter-test-key-1' });
    const people = await find(await job('www.acme.de'));

    expect(search).toHaveBeenCalledWith('hunter-test-key-1', { domain: 'acme.de' });
    expect(people.contacts).toEqual([
      expect.objectContaining({
        name: 'Tom Keller',
        email: 'tom.keller@acme.de',
        roleKind: 'HIRING_LEAD',
        evidenceConfidence: 'MEDIUM',
        evidence: [
          {
            source: 'HUNTER',
            url: 'https://acme.de/blog/tom',
            quote: TOM.quote,
            quoteMatched: true,
          },
        ],
        emailChecks: [{ state: 'PROVIDER_VALID', url: 'https://acme.de/blog/tom' }],
      }),
    ]);
    expect(people.search.pages).toContainEqual({
      source: 'HUNTER',
      url: 'https://hunter.io/search/acme.de',
      found: 1,
      skipped: null,
    });
  });

  it('asks by company name when no website is known', async () => {
    await t.gql(SAVE_KEY, { value: 'hunter-test-key-1' });
    await find(await job());
    expect(search).toHaveBeenCalledWith('hunter-test-key-1', { company: 'Acme GmbH' });
  });

  it('says why Hunter gave nothing, and the search still finishes', async () => {
    await t.gql(SAVE_KEY, { value: 'hunter-test-key-1' });
    search.mockRejectedValue(new HunterError('NO_CREDITS'));
    const people = await find(await job('acme.de'));
    expect(people.search.status).toBe('DONE');
    expect(people.search.pages).toContainEqual(
      expect.objectContaining({ source: 'HUNTER', skipped: 'NO_CREDITS' }),
    );
  });

  it('stops at the daily limit, so a busy day cannot use up your credits', async () => {
    await t.gql(SAVE_KEY, { value: 'hunter-test-key-1' });
    const usage = t.app.get(UsageService);
    const real = usage.limit.bind(usage);
    const limit = vi
      .spyOn(usage, 'limit')
      .mockImplementation((kind) => (kind === 'PROVIDER' ? 1 : real(kind)));
    await find(await job('acme.de'));
    const second = await t.prisma.job.create({
      data: { source: 'MANUAL', title: 'Backend Developer', companyId, postedAt: new Date() },
    });
    await t.prisma.userJob.create({ data: { userId: 1, jobId: second.id } });
    const people = await find(second.id);
    expect(search).toHaveBeenCalledTimes(1);
    expect(people.search.pages).toContainEqual(
      expect.objectContaining({ source: 'HUNTER', skipped: 'DAILY_LIMIT' }),
    );
    limit.mockRestore();
  });

  it('reuses the saved answer when the search runs again after a crash', async () => {
    await t.gql(SAVE_KEY, { value: 'hunter-test-key-1' });
    const jobId = await job('acme.de');
    await find(jobId);
    // The same background job runs again, as after a crash: Hunter is not asked twice.
    const done = await t.prisma.backgroundJob.findFirstOrThrow({
      where: { kind: 'people-search' },
    });
    expect(done.checkpoint).toMatchObject({
      hunter: [expect.objectContaining({ name: 'Tom Keller' })],
    });
    await t.prisma.backgroundJob.update({
      where: { id: done.id },
      data: { status: 'QUEUED', runAt: new Date(), attempts: 0 },
    });
    await t.app.get(JobRunnerService).drain();
    expect(search).toHaveBeenCalledTimes(1);
    expect(await t.prisma.contact.count()).toBe(1);
  });

  it('Find with Hunter: says to add a key first, then asks Hunter now and replaces its line', async () => {
    const jobId = await job('acme.de');
    const missing = await t.gql(HUNTER_NOW, { jobId });
    expect(missing.errors?.[0]?.extensions?.['apiCode']).toBe('HUNTER_KEY_MISSING');
    expect(search).not.toHaveBeenCalled();

    // A full search without a key: no Hunter line yet.
    await find(jobId);
    await t.gql(SAVE_KEY, { value: 'hunter-test-key-1' });
    search.mockRejectedValueOnce(new HunterError('RATE_LIMIT'));
    type Now = { findPeopleWithHunter: People['jobPeople'] };
    const busy = (await t.gql<Now>(HUNTER_NOW, { jobId })).data!.findPeopleWithHunter;
    expect(busy.search.pages.filter((p) => p.source === 'HUNTER')).toEqual([
      { source: 'HUNTER', found: 0, skipped: 'RATE_LIMIT' },
    ]);

    const again = (await t.gql<Now>(HUNTER_NOW, { jobId })).data!.findPeopleWithHunter;
    // Still one Hunter line, now with Tom; the job ad's line stays.
    expect(again.search.pages.filter((p) => p.source === 'HUNTER')).toEqual([
      { source: 'HUNTER', found: 1, skipped: null },
    ]);
    expect(again.search.pages.map((p) => p.source)).toContain('JOB_AD');
    expect(again.contacts.map((c) => c.name)).toEqual(['Tom Keller']);
    expect((await t.gql(HUNTER_USAGE)).data).toEqual({
      hunterSearchUsage: { left: 18, limit: 20 },
    });
  });

  it('Find with Hunter works before any full search, and refuses a job not on your list', async () => {
    await t.gql(SAVE_KEY, { value: 'hunter-test-key-1' });
    const jobId = await job();
    type Now = { findPeopleWithHunter: People['jobPeople'] };
    const people = (await t.gql<Now>(HUNTER_NOW, { jobId })).data!.findPeopleWithHunter;
    expect(search).toHaveBeenCalledWith('hunter-test-key-1', { company: 'Acme GmbH' });
    expect(people.search).toEqual({
      status: 'DONE',
      pages: [{ source: 'HUNTER', found: 1, skipped: null }],
    });
    // A job that is not on your list is "not found", like a wrong id.
    const notYours = await t.prisma.job.create({
      data: { source: 'MANUAL', title: 'Other', companyId, postedAt: new Date() },
    });
    const other = await t.gql(HUNTER_NOW, { jobId: notYours.id });
    expect(other.errors?.[0]?.extensions?.['apiCode']).toBe('JOB_NOT_FOUND');
  });

  it('tests a key without spending a search', async () => {
    await t.gql(SAVE_KEY, { value: 'hunter-test-key-1' });
    const check = vi.spyOn(t.app.get(HunterClient), 'check').mockResolvedValue();
    expect((await t.gql(TEST_KEY)).data).toEqual({ testApiKey: { ok: true, error: null } });
    check.mockRejectedValue(new HunterError('KEY_INVALID'));
    expect((await t.gql(TEST_KEY)).data).toEqual({
      testApiKey: { ok: false, error: 'Hunter does not accept this key.' },
    });
    check.mockRestore();
    expect(search).not.toHaveBeenCalled();
  });
});
