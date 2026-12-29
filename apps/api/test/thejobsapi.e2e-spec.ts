import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { TestApp } from './helpers';
import { createTestApp, resetDatabase, seedTestUsers } from './helpers';

const TJ_URL = 'https://thejobsapi.test';

const SYNC = /* GraphQL */ `
  mutation Sync($input: SyncJobsInput!) {
    syncJobs(input: $input) {
      pages
      fetched
      created
      hasMore
      creditsRemaining
      warnings
      bySource {
        source
        skipped
        hasMore
      }
    }
  }
`;
const SAVE_KEY = /* GraphQL */ `
  mutation ($value: String!) {
    saveApiKey(input: { kind: THEJOBSAPI, value: $value }) {
      kind
      last4
    }
  }
`;
const TEST_KEY = /* GraphQL */ `
  mutation {
    testApiKey(kind: THEJOBSAPI) {
      ok
      credits
      error
    }
  }
`;
const MY_KEYS = /* GraphQL */ `
  query {
    myApiKeys {
      kind
      credits
      requestsLeft
    }
  }
`;

type Result = {
  syncJobs: {
    pages: number;
    fetched: number;
    created: number;
    hasMore: boolean;
    creditsRemaining: number | null;
    warnings: string[];
    bySource: { source: string; skipped: string | null; hasMore: boolean }[] | null;
  };
};

const job = (id: number, title: string, over: Record<string, unknown> = {}) => ({
  id,
  title,
  organization: 'Acme GmbH',
  organization_url: 'https://www.acme.de',
  url: `https://acme.wd3.myworkdayjobs.com/jobs/${id}`,
  date_posted: new Date().toISOString(),
  locations_derived: ['München, Bayern, Germany'],
  cities_derived: ['München'],
  country: 'DE',
  source: 'workday',
  employment_type: ['FULL_TIME'],
  description_text: 'Build data pipelines with Python.',
  salary: { currency: 'EUR', value: { minValue: 60000, maxValue: 70000, unitText: 'YEAR' } },
  ...over,
});

/** What the fake API answers next, by country. */
let pages: Record<string, { jobs: unknown[]; next_cursor: string | null }[]> = {};
let calls: URLSearchParams[] = [];
let status = 200;
let headers: Record<string, string> = {};
let unknownCity = false;

const server = setupServer(
  http.get('https://www.arbeitnow.com/api/job-board-api', () => HttpResponse.json({ data: [] })),
  http.get(`${TJ_URL}/v1/jobs`, ({ request }) => {
    const params = new URL(request.url).searchParams;
    calls.push(params);
    if (request.headers.get('authorization') !== 'Bearer tja_key_12345') {
      return new HttpResponse(null, { status: 401 });
    }
    if (status !== 200) return new HttpResponse(null, { status, headers });
    if (unknownCity && params.get('city')) return new HttpResponse(null, { status: 400 });
    const country = params.get('country') ?? 'US';
    const page = pages[country]?.shift() ?? { jobs: [], next_cursor: null };
    return HttpResponse.json(page, {
      headers: { 'x-jobs-remaining': '9800', 'x-requests-remaining': '4990' },
    });
  }),
  http.get(`${TJ_URL}/v1/active-ats-count`, ({ request }) => {
    if (request.headers.get('authorization') !== 'Bearer tja_key_12345') {
      return new HttpResponse(null, { status: 401 });
    }
    return HttpResponse.json(
      { count: 12 },
      { headers: { 'x-jobs-remaining': '10000', 'x-requests-remaining': '4999' } },
    );
  }),
);

describe('The Jobs API', () => {
  let t: TestApp;

  beforeAll(async () => {
    server.listen({ onUnhandledFrame: 'bypass' });
    t = await createTestApp({ THEJOBSAPI_API_URL: TJ_URL });
  });
  afterAll(async () => {
    await t.app.close();
    server.close();
  });
  beforeEach(async () => {
    pages = {};
    calls = [];
    status = 200;
    headers = {};
    unknownCity = false;
    await resetDatabase(t.prisma);
    await seedTestUsers(t.prisma);
  });

  const input = (over: Record<string, unknown> = {}) => ({
    source: 'THEJOBSAPI',
    titles: ['Data Engineer'],
    countryCodes: ['DE'],
    maxAgeDays: 7,
    pageSize: 25,
    maxPages: 4,
    onlyNew: true,
    ...over,
  });
  const saveKey = (value = 'tja_key_12345') => t.gql(SAVE_KEY, { value });

  it('needs a key first', async () => {
    const res = await t.gql(SYNC, { input: input() });
    expect(res.errors?.[0]?.extensions?.['apiCode']).toBe('THEJOBSAPI_KEY_MISSING');
  });

  it('checks a key with a count and remembers what is left this month', async () => {
    await saveKey();
    const ok = await t.gql<{ testApiKey: { ok: boolean; credits: number | null } }>(TEST_KEY);
    expect(ok.data?.testApiKey).toMatchObject({ ok: true, credits: 10000 });
    const keys = await t.gql<{ myApiKeys: Record<string, unknown>[] }>(MY_KEYS);
    expect(keys.data?.myApiKeys).toContainEqual({
      kind: 'THEJOBSAPI',
      credits: 10000,
      requestsLeft: 4999,
    });

    await saveKey('wrong_key_999');
    const bad = await t.gql<{ testApiKey: { ok: boolean; error: string } }>(TEST_KEY);
    expect(bad.data?.testApiKey.ok).toBe(false);
    expect(bad.data?.testApiKey.error).toMatch(/didn't accept your key/);
  });

  it('imports German jobs with the search filters and saves what is left of the plan', async () => {
    await saveKey();
    pages = {
      DE: [
        {
          jobs: [
            job(1, 'Data Engineer'),
            job(2, 'Senior Data Engineer'),
            job(3, 'Data Engineer (old)', { date_posted: '2020-01-01T00:00:00Z' }),
            job(4, 'Data Engineer (low pay)', {
              salary: { currency: 'EUR', value: { maxValue: 30000, unitText: 'YEAR' } },
            }),
            job(5, 'Data Engineer', { organization: null }),
          ],
          next_cursor: null,
        },
      ],
    };
    const res = await t.gql<Result>(SYNC, {
      input: input({
        titles: ['Data Engineer', 'Data Analyst'],
        locations: ['München'],
        remoteOnly: true,
        employmentTypes: ['full-time'],
        excludeTitles: ['senior'],
        minSalaryEur: 50000,
        skills: ['Python'],
      }),
    });
    expect(res.errors).toBeUndefined();
    expect(res.data?.syncJobs).toMatchObject({
      pages: 1,
      fetched: 4,
      created: 1,
      hasMore: false,
      creditsRemaining: 9800,
    });
    const sent = calls[0];
    expect(sent?.get('country')).toBe('DE');
    expect(sent?.get('title')).toBe('"Data Engineer" OR "Data Analyst"');
    expect(sent?.get('city')).toBe('München');
    expect(sent?.get('remote')).toBe('true');
    expect(sent?.get('employment_type')).toBe('FULL_TIME');
    expect(sent?.get('skill')).toBe('Python');
    expect(sent?.get('window')).toBe('7d');
    expect(sent?.get('limit')).toBe('100');

    const saved = await t.prisma.job.findUniqueOrThrow({ where: { externalId: 'tj:1' } });
    expect(saved).toMatchObject({
      source: 'THEJOBSAPI',
      provider: 'workday',
      city: 'München',
      countryCode: 'DE',
      url: 'https://acme.wd3.myworkdayjobs.com/jobs/1',
      salaryMinUsd: Math.round(60000 * 1.08),
    });
    const key = await t.prisma.apiKey.findFirstOrThrow({ where: { kind: 'THEJOBSAPI' } });
    expect(key).toMatchObject({ credits: 9800, requestsLeft: 4990 });
  });

  it('searches the whole country when it does not know the city', async () => {
    await saveKey();
    unknownCity = true;
    pages = { GB: [{ jobs: [job(10, 'Data Engineer', { country: 'GB' })], next_cursor: null }] };
    const res = await t.gql<Result>(SYNC, {
      input: input({ countryCodes: ['UK'], locations: ['Nowhere'] }),
    });
    expect(res.errors).toBeUndefined();
    expect(res.data?.syncJobs.created).toBe(1);
    expect(calls.map((c) => [c.get('country'), c.get('city')])).toEqual([
      ['GB', 'Nowhere'],
      ['GB', null],
    ]);
  });

  it('asks all five countries for 20 jobs each when no country is picked', async () => {
    await saveKey();
    const res = await t.gql<Result>(SYNC, { input: input({ countryCodes: [] }) });
    expect(res.errors).toBeUndefined();
    expect(calls.map((c) => c.get('country'))).toEqual(['US', 'CA', 'GB', 'AU', 'DE']);
    expect(calls.every((c) => c.get('limit') === '20')).toBe(true);
  });

  it('follows short pages, then "More jobs" goes on from where each country stopped', async () => {
    await saveKey();
    pages = {
      DE: [
        { jobs: [], next_cursor: 'de-2' },
        // Titles of their own: one aggregator's same company, title and city is saved once.
        { jobs: [job(20, 'Data Engineer')], next_cursor: 'de-3' },
        { jobs: [job(21, 'Data Engineer II')], next_cursor: 'de-4' },
        { jobs: [job(22, 'Data Engineer III')], next_cursor: null },
      ],
    };
    const first = await t.gql<Result>(SYNC, { input: input() });
    expect(first.data?.syncJobs).toMatchObject({ pages: 3, fetched: 2, hasMore: true });

    const more = await t.gql<Result>(SYNC, { input: input({ resume: true }) });
    expect(more.errors).toBeUndefined();
    expect(more.data?.syncJobs).toMatchObject({ pages: 1, created: 1, hasMore: false });
    expect(calls.at(-1)?.get('cursor')).toBe('de-4');

    const none = await t.gql(SYNC, { input: input({ resume: true }) });
    expect(none.errors?.[0]?.extensions?.['apiCode']).toBe('NOTHING_TO_CONTINUE');
  });

  it('is skipped for Bahrain, with a line saying why', async () => {
    await saveKey();
    const alone = await t.gql(SYNC, { input: input({ countryCodes: ['BH'] }) });
    expect(alone.errors?.[0]?.extensions?.['apiCode']).toBe('NO_BOARD_FOR_COUNTRY');

    const res = await t.gql<Result>(SYNC, {
      input: input({
        source: 'ARBEITNOW',
        extraSources: ['THEJOBSAPI'],
        countryCodes: ['BH', 'AT'],
      }),
    });
    expect(res.errors).toBeUndefined();
    expect(res.data?.syncJobs.warnings).toContain(
      'The Jobs API only covers the US, Canada, the UK, Australia and Germany, so it was skipped.',
    );
    expect(calls).toHaveLength(0);
  });

  it('runs first in a search with several boards and names its problems', async () => {
    await saveKey('wrong_key_999');
    const res = await t.gql<Result>(SYNC, {
      input: input({ extraSources: ['ARBEITNOW'] }),
    });
    expect(res.errors).toBeUndefined();
    expect(res.data?.syncJobs.bySource?.[0]).toMatchObject({
      source: 'THEJOBSAPI',
      skipped: 'THEJOBSAPI_KEY_REJECTED',
    });
  });

  it('tells a used-up plan from a short pause', async () => {
    await saveKey();
    status = 429;
    headers = { 'x-jobs-remaining': '0', 'x-requests-remaining': '120' };
    const usedUp = await t.gql(SYNC, { input: input() });
    expect(usedUp.errors?.[0]?.extensions?.['apiCode']).toBe('THEJOBSAPI_LIMIT_REACHED');

    headers = { 'retry-after': '20' };
    const pause = await t.gql(SYNC, { input: input() });
    expect(pause.errors?.[0]?.extensions?.['apiCode']).toBe('THEJOBSAPI_BUSY');

    status = 500;
    const down = await t.gql(SYNC, { input: input() });
    expect(down.errors?.[0]?.extensions?.['apiCode']).toBe('SOURCE_DOWN');
  });

  it('skips a country the plan does not include, and fails when none is left', async () => {
    await saveKey();
    status = 403;
    const res = await t.gql(SYNC, { input: input({ countryCodes: ['DE', 'US'] }) });
    expect(res.errors?.[0]?.extensions?.['apiCode']).toBe('THEJOBSAPI_COUNTRY_NOT_IN_PLAN');
    expect(calls).toHaveLength(2);
  });
});
