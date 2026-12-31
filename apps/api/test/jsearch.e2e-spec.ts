import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { JSEARCH_ONE_COUNTRY_WARNING } from '../src/jsearch/jsearch-sync.service';
import { SchedulerService } from '../src/saved-searches/scheduler.service';
import type { TestApp } from './helpers';
import { createTestApp, resetDatabase, seedTestUsers } from './helpers';

const JS_URL = 'https://jsearch.test/jsearch';

const SYNC = /* GraphQL */ `
  mutation Sync($input: SyncJobsInput!) {
    syncJobs(input: $input) {
      pages
      fetched
      created
      updated
      hasMore
      creditsCharged
      creditsRemaining
      resumed
      warnings
    }
  }
`;
const SAVE_KEY = /* GraphQL */ `
  mutation {
    saveApiKey(input: { kind: JSEARCH, value: "js-test-key-1234" }) {
      kind
      last4
      monthlyLimit
      usedThisMonth
      limitReached
    }
  }
`;
const KEYS = /* GraphQL */ `
  query {
    myApiKeys {
      kind
      monthlyLimit
      usedThisMonth
      limitReached
    }
  }
`;
const LIMIT = /* GraphQL */ `
  mutation ($limit: Int) {
    setApiKeyLimit(input: { kind: JSEARCH, limit: $limit }) {
      monthlyLimit
      limitReached
    }
  }
`;
const TEST = /* GraphQL */ `
  mutation {
    testApiKey(kind: JSEARCH) {
      ok
      error
    }
  }
`;
const SAVE = /* GraphQL */ `
  mutation ($input: SavedSearchInput!) {
    createSavedSearch(input: $input) {
      id
      source
    }
  }
`;

const job = (n: number, over: Record<string, unknown> = {}) => ({
  job_id: `long-id-${n}`,
  job_uid: `uid${n}==`,
  job_title: `Frontend Developer ${n}`,
  employer_name: `Firma ${n}`,
  employer_website: `https://www.firma${n}.de`,
  job_publisher: 'LinkedIn',
  job_apply_link: `https://www.linkedin.com/jobs/view/${n}`,
  job_description: 'We build web apps with React and TypeScript for our customers in Berlin.',
  work_arrangement: 'hybrid',
  job_posted_at_datetime_utc: new Date(Date.now() - 86_400_000).toISOString(),
  job_location: 'Berlin, Germany',
  job_city: 'Berlin',
  job_country: 'DE',
  ...over,
});

let requests: URLSearchParams[] = [];
let keysSent: (string | null)[] = [];
let reply: () => Response = () => HttpResponse.json({});
const server = setupServer(
  http.get(`${JS_URL}/search-v2`, ({ request }) => {
    requests.push(new URL(request.url).searchParams);
    keysSent.push(request.headers.get('x-api-key'));
    return reply();
  }),
);

/** Page 1 has jobs 1-2 and a cursor; page 2 (cursor "c2") has job 3 and no cursor. */
const twoPages = () => {
  const cursor = requests.at(-1)?.get('cursor');
  return cursor === 'c2'
    ? HttpResponse.json({ status: 'OK', data: { jobs: [job(3)] } })
    : HttpResponse.json({ status: 'OK', data: { jobs: [job(1), job(2)], cursor: 'c2' } });
};

describe('JSearch import', () => {
  let t: TestApp;
  let scheduler: SchedulerService;

  beforeAll(async () => {
    server.listen({ onUnhandledFrame: 'bypass' });
    t = await createTestApp({ JSEARCH_API_URL: JS_URL });
    scheduler = t.app.get(SchedulerService);
  });
  afterAll(async () => {
    await t.app.close();
    server.close();
  });
  beforeEach(async () => {
    requests = [];
    keysSent = [];
    reply = twoPages;
    await resetDatabase(t.prisma);
    await seedTestUsers(t.prisma);
  });

  const input = (over: Record<string, unknown> = {}) => ({
    source: 'JSEARCH',
    titles: ['frontend developer', 'react developer'],
    locations: ['Berlin'],
    countryCodes: ['DE'],
    maxAgeDays: 3,
    pageSize: 10,
    maxPages: 1,
    onlyNew: true,
    ...over,
  });

  it('does not count the jobs you deleted, even when another board saved them', async () => {
    await t.gql(SAVE_KEY);
    await t.prisma.removedJob.create({ data: { userId: 1, externalId: 'js:uid1==' } });
    // Job 2 was saved from another board under the same link, then deleted by you.
    const company = await t.prisma.company.create({ data: { name: 'Firma 2' } });
    await t.prisma.job.create({
      data: {
        externalId: 'ba:job-2',
        source: 'ARBEITSAGENTUR',
        title: 'Frontend Developer 2',
        url: 'https://www.linkedin.com/jobs/view/2',
        postedAt: new Date(),
        companyId: company.id,
      },
    });
    await t.prisma.removedJob.create({ data: { userId: 1, externalId: 'ba:job-2' } });

    const res = await t.gql<{ syncJobs: Record<string, unknown> }>(SYNC, { input: input() });

    expect(res.data?.syncJobs).toMatchObject({ fetched: 2, created: 0 });
    expect(await t.prisma.userJob.count({ where: { userId: 1 } })).toBe(0);
  });

  it('says when it looked in one country only', async () => {
    await t.gql(SAVE_KEY);

    const one = await t.gql<{ syncJobs: { warnings: string[] } }>(SYNC, { input: input() });
    const none = await t.gql<{ syncJobs: { warnings: string[] } }>(SYNC, {
      input: input({ countryCodes: [], titles: ['vue developer'] }),
    });

    expect(one.data?.syncJobs.warnings).toEqual([]);
    expect(none.data?.syncJobs.warnings).toEqual([JSEARCH_ONE_COUNTRY_WARNING]);
  });

  it('asks for a key first', async () => {
    const res = await t.gql(SYNC, { input: input() });
    expect(res.errors?.[0]?.extensions?.['apiCode']).toBe('JSEARCH_KEY_MISSING');
    expect(requests).toHaveLength(0);
  });

  it('saves one page of jobs for one request, and counts it', async () => {
    const saved = await t.gql(SAVE_KEY);
    expect(saved.data).toEqual({
      saveApiKey: {
        kind: 'JSEARCH',
        last4: '1234',
        monthlyLimit: 200,
        usedThisMonth: 0,
        limitReached: false,
      },
    });

    const res = await t.gql<{ syncJobs: Record<string, unknown> }>(SYNC, {
      input: input({ employmentTypes: ['full-time', 'contract'], remoteOnly: true }),
    });

    expect(res.errors).toBeUndefined();
    expect(res.data?.syncJobs).toMatchObject({
      pages: 1,
      fetched: 2,
      created: 2,
      hasMore: true,
      creditsCharged: 0,
      creditsRemaining: 199,
    });
    expect(keysSent).toEqual(['js-test-key-1234']);
    const sent = requests[0]!;
    expect(sent.get('query')).toBe('frontend developer OR react developer in Berlin');
    expect(sent.get('country')).toBe('de');
    expect(sent.get('num_pages')).toBe('1');
    expect(sent.get('date_posted')).toBe('3days');
    expect(sent.get('work_from_home')).toBe('true');
    expect(sent.get('employment_types')).toBe('FULLTIME,CONTRACTOR');

    const saved1 = await t.prisma.job.findUniqueOrThrow({
      where: { externalId: 'js:uid1==' },
      include: { company: true },
    });
    expect(saved1).toMatchObject({
      source: 'JSEARCH',
      title: 'Frontend Developer 1',
      provider: 'LinkedIn',
      url: 'https://www.linkedin.com/jobs/view/1',
      city: 'Berlin',
      countryCode: 'DE',
      workplace: 'HYBRID',
    });
    expect(saved1.company).toMatchObject({ name: 'Firma 1', domain: 'firma1.de' });
    const keys = await t.gql<{ myApiKeys: Record<string, unknown>[] }>(KEYS);
    expect(keys.data?.myApiKeys).toContainEqual({
      kind: 'JSEARCH',
      monthlyLimit: 200,
      usedThisMonth: 1,
      limitReached: false,
    });
  });

  it('continues with the next page, 1 request each', async () => {
    await t.gql(SAVE_KEY);
    await t.gql(SYNC, { input: input() });

    const rest = await t.gql<{ syncJobs: Record<string, unknown> }>(SYNC, {
      input: input({ resume: true }),
    });

    expect(rest.data?.syncJobs).toMatchObject({
      fetched: 1,
      created: 1,
      hasMore: false,
      resumed: true,
      creditsRemaining: 198,
    });
    expect(requests[1]?.get('cursor')).toBe('c2');
    expect(await t.prisma.job.count()).toBe(3);
  });

  it('does not save a job twice when another source has the same link', async () => {
    await t.gql(SAVE_KEY);
    const company = await t.prisma.company.create({ data: { name: 'Firma 1' } });
    await t.prisma.job.create({
      data: {
        externalId: 'ba:1',
        source: 'ARBEITSAGENTUR',
        title: 'Frontend Developer 1',
        url: 'https://www.linkedin.com/jobs/view/1',
        postedAt: new Date(),
        companyId: company.id,
      },
    });

    const res = await t.gql<{ syncJobs: Record<string, unknown> }>(SYNC, { input: input() });

    expect(res.data?.syncJobs).toMatchObject({ fetched: 2, created: 2 });
    expect(await t.prisma.job.count()).toBe(2);
    expect(await t.prisma.userJob.count({ where: { userId: 1 } })).toBe(2);
  });

  it('stops at your monthly limit and tells you once', async () => {
    await t.gql(SAVE_KEY);
    const limit = await t.gql(LIMIT, { limit: 1 });
    expect(limit.data).toEqual({ setApiKeyLimit: { monthlyLimit: 1, limitReached: false } });

    await t.gql(SYNC, { input: input() });
    const again = await t.gql(SYNC, { input: input({ resume: true }) });

    expect(again.errors?.[0]?.extensions?.['apiCode']).toBe('JSEARCH_LIMIT_REACHED');
    expect(requests).toHaveLength(1);
    const bell = await t.prisma.notification.findMany({ where: { userId: 1 } });
    expect(bell.map((n) => n.kind).sort()).toEqual(['JSEARCH_LIMIT', 'JSEARCH_LOW']);

    // A bigger plan: searches go on.
    const bigger = await t.gql(LIMIT, { limit: 10_000 });
    expect(bigger.data).toEqual({ setApiKeyLimit: { monthlyLimit: 10_000, limitReached: false } });
  });

  it('pauses when JSearch says the plan is used up', async () => {
    await t.gql(SAVE_KEY);
    reply = () =>
      HttpResponse.json(
        { message: 'You have exceeded the MONTHLY quota for Requests on your current plan' },
        { status: 429 },
      );

    const res = await t.gql(SYNC, { input: input() });

    expect(res.errors?.[0]?.extensions?.['apiCode']).toBe('JSEARCH_LIMIT_REACHED');
    const keys = await t.gql<{ myApiKeys: Record<string, unknown>[] }>(KEYS);
    expect(keys.data?.myApiKeys).toContainEqual(
      expect.objectContaining({ kind: 'JSEARCH', limitReached: true }),
    );
  });

  it('says "too many at once" and "key not accepted" in plain words', async () => {
    await t.gql(SAVE_KEY);
    reply = () => HttpResponse.json({ message: 'Too many requests' }, { status: 429 });
    const busy = await t.gql(SYNC, { input: input() });
    expect(busy.errors?.[0]?.extensions?.['apiCode']).toBe('JSEARCH_BUSY');

    reply = () => HttpResponse.json({ message: 'Invalid API key' }, { status: 401 });
    const rejected = await t.gql(SYNC, { input: input() });
    expect(rejected.errors?.[0]?.extensions?.['apiCode']).toBe('JSEARCH_KEY_REJECTED');

    const test = await t.gql<{ testApiKey: { ok: boolean; error: string | null } }>(TEST);
    expect(test.data?.testApiKey.ok).toBe(false);
  });

  it('tests a key with one small search', async () => {
    await t.gql(SAVE_KEY);
    const res = await t.gql<{ testApiKey: { ok: boolean } }>(TEST);
    expect(res.data?.testApiKey).toEqual({ ok: true, error: null });
    expect(requests[0]?.get('country')).toBe('de');
  });

  it('a scheduled search waits for next month once the limit is used up', async () => {
    await t.gql(SAVE_KEY);
    await t.gql(LIMIT, { limit: 1 });
    await t.gql(SYNC, { input: input() });
    const saved = await t.gql<{ createSavedSearch: { id: number; source: string } }>(SAVE, {
      input: { name: 'Frontend Berlin', ...input() },
    });
    expect(saved.data?.createSavedSearch.source).toBe('JSEARCH');
    const id = saved.data!.createSavedSearch.id;
    await t.prisma.savedSearch.update({
      where: { id },
      data: { schedule: 'DAILY', nextRunAt: new Date(Date.now() - 60_000) },
    });
    requests = [];

    const ran = await scheduler.runDue(new Date());

    expect(ran).toBe(0);
    expect(requests).toHaveLength(0);
    const row = await t.prisma.savedSearch.findUniqueOrThrow({ where: { id } });
    expect(row.scheduleNote).toMatch(/^JSEARCH_PAUSED \d{4}-\d{2}-01$/);
  });
});
