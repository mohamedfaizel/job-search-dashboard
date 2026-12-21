import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { TestApp } from './helpers';
import { createTestApp, resetDatabase, seedTestUsers } from './helpers';

const AZ_URL = 'https://adzuna.test/jobs';

const SYNC = /* GraphQL */ `
  mutation Sync($input: SyncJobsInput!) {
    syncJobs(input: $input) {
      pages
      fetched
      created
      updated
      merged
    }
  }
`;
const SAVE = /* GraphQL */ `
  mutation ($input: SavedSearchInput!) {
    createSavedSearch(input: $input) {
      id
      source
      extraSources
    }
  }
`;
const RUN = /* GraphQL */ `
  mutation ($id: Int!) {
    runSavedSearch(id: $id) {
      fetched
      created
      merged
      bySource {
        source
        fetched
        created
        merged
        skipped
      }
    }
  }
`;
const SAVE_ADZUNA = /* GraphQL */ `
  mutation ($value: String!) {
    saveApiKey(input: { kind: ADZUNA, value: $value }) {
      kind
      last4
    }
  }
`;

const now = Math.floor(Date.now() / 1000);
const arbeitnowJob = (slug: string, title: string, over: Record<string, unknown> = {}) => ({
  slug,
  company_name: 'Acme GmbH',
  title,
  description: '<p>Build APIs with Node.js and TypeScript.</p>',
  remote: false,
  url: `https://www.arbeitnow.com/jobs/companies/acme/${slug}`,
  tags: ['IT'],
  job_types: ['Full Time'],
  location: 'Berlin',
  created_at: now - 3600,
  ...over,
});
const adzunaJob = (id: string, title: string) => ({
  id,
  title: `<strong>${title}</strong>`,
  description: 'Build APIs with Node.js…',
  redirect_url: `https://www.adzuna.de/details/${id}`,
  created: new Date().toISOString(),
  company: { display_name: 'Acme GmbH' },
  location: { display_name: 'Berlin', area: ['Deutschland', 'Berlin', 'Berlin'] },
  contract_time: 'full_time',
});

let adzunaCalls: URLSearchParams[] = [];
let adzunaPath = '';
let adzunaStatus = 200;
const server = setupServer(
  http.get('https://www.arbeitnow.com/api/job-board-api', ({ request }) => {
    const page = new URL(request.url).searchParams.get('page');
    if (page !== '1') return HttpResponse.json({ data: [] });
    return HttpResponse.json({
      data: [
        arbeitnowJob('backend-1', 'Backend Developer (m/w/d)'),
        arbeitnowJob('sales-1', 'Account Executive'),
        arbeitnowJob('old-1', 'Backend Developer Old', { created_at: now - 40 * 86400 }),
      ],
    });
  }),
  http.get(`${AZ_URL}/:country/search/1`, ({ request, params }) => {
    adzunaPath = String(params['country']);
    adzunaCalls.push(new URL(request.url).searchParams);
    if (adzunaStatus !== 200) return new HttpResponse(null, { status: adzunaStatus });
    return HttpResponse.json({
      count: 2,
      results: [adzunaJob('9001', 'Backend Developer'), adzunaJob('9002', 'Backend Engineer')],
    });
  }),
);

describe('Adzuna, Arbeitnow and searches that look in several places', () => {
  let t: TestApp;

  beforeAll(async () => {
    server.listen({ onUnhandledFrame: 'bypass' });
    t = await createTestApp({ ADZUNA_API_URL: AZ_URL });
  });
  afterAll(async () => {
    await t.app.close();
    server.close();
  });
  beforeEach(async () => {
    adzunaCalls = [];
    adzunaStatus = 200;
    await resetDatabase(t.prisma);
    await seedTestUsers(t.prisma);
  });

  const input = (source: string, over: Record<string, unknown> = {}) => ({
    source,
    titles: ['Backend Developer'],
    locations: ['Berlin'],
    countryCodes: ['DE'],
    maxAgeDays: 7,
    pageSize: 25,
    maxPages: 1,
    onlyNew: true,
    ...over,
  });

  it('imports the Arbeitnow jobs that fit the search', async () => {
    const res = await t.gql<{ syncJobs: Record<string, number> }>(SYNC, {
      input: input('ARBEITNOW'),
    });
    expect(res.errors).toBeUndefined();
    expect(res.data?.syncJobs).toMatchObject({ fetched: 1, created: 1, merged: 0 });
    const job = await t.prisma.job.findUniqueOrThrow({ where: { externalId: 'an:backend-1' } });
    expect(job).toMatchObject({ source: 'ARBEITNOW', provider: 'arbeitnow' });
  });

  it('needs an Adzuna key, and a key in the "App ID:key" form', async () => {
    const res = await t.gql(SYNC, { input: input('ADZUNA') });
    expect(res.errors?.[0]?.extensions?.['apiCode']).toBe('ADZUNA_KEY_MISSING');
    const bad = await t.gql(SAVE_ADZUNA, { value: 'onlyonepart' });
    expect(bad.errors?.[0]?.extensions?.['apiCode']).toBe('API_KEY_INVALID');
    expect(adzunaCalls).toHaveLength(0);
  });

  it('calls Adzuna once per title, and keeps a job found on Arbeitnow too only once', async () => {
    await t.gql(SYNC, { input: input('ARBEITNOW') });
    const saved = await t.gql(SAVE_ADZUNA, { value: 'app123:key4567890' });
    expect(saved.data).toEqual({ saveApiKey: { kind: 'ADZUNA', last4: '7890' } });

    const res = await t.gql<{ syncJobs: Record<string, number> }>(SYNC, {
      input: input('ADZUNA', { titles: ['Backend Developer', 'Backend Engineer'] }),
    });
    expect(res.errors).toBeUndefined();
    expect(adzunaPath).toBe('de');
    expect(adzunaCalls.map((p) => p.get('what_phrase'))).toEqual([
      'Backend Developer',
      'Backend Engineer',
    ]);
    expect(adzunaCalls[0]?.get('app_id')).toBe('app123');
    expect(adzunaCalls[0]?.get('app_key')).toBe('key4567890');
    expect(adzunaCalls[0]?.get('where')).toBe('Berlin');
    // "Backend Developer" at Acme in Berlin is the Arbeitnow job: kept once, both boards named.
    expect(res.data?.syncJobs).toMatchObject({ fetched: 2, created: 1, merged: 1 });
    const twin = await t.prisma.job.findUniqueOrThrow({ where: { externalId: 'an:backend-1' } });
    expect(twin.alsoOn).toEqual(['adzuna']);
    expect(await t.prisma.job.count({ where: { source: 'ADZUNA' } })).toBe(1);
  });

  it('runs a saved search in every place it names, skipping a place with no key', async () => {
    const made = await t.gql<{ createSavedSearch: { id: number; extraSources: string[] } }>(SAVE, {
      input: {
        ...input('ARBEITNOW'),
        name: 'Backend everywhere',
        extraSources: ['ADZUNA', 'ARBEITNOW', 'JSEARCH'],
      },
    });
    expect(made.errors).toBeUndefined();
    // The main place isn't repeated.
    expect(made.data?.createSavedSearch.extraSources).toEqual(['ADZUNA', 'JSEARCH']);

    const res = await t.gql<{ runSavedSearch: Record<string, unknown> }>(RUN, {
      id: made.data?.createSavedSearch.id,
    });
    expect(res.errors).toBeUndefined();
    expect(res.data?.runSavedSearch).toEqual({
      fetched: 1,
      created: 1,
      merged: 0,
      bySource: [
        { source: 'ARBEITNOW', fetched: 1, created: 1, merged: 0, skipped: null },
        { source: 'ADZUNA', fetched: 0, created: 0, merged: 0, skipped: 'ADZUNA_KEY_MISSING' },
        { source: 'JSEARCH', fetched: 0, created: 0, merged: 0, skipped: 'JSEARCH_KEY_MISSING' },
      ],
    });
  });

  it('fails only when every place fails', async () => {
    const made = await t.gql<{ createSavedSearch: { id: number } }>(SAVE, {
      input: { ...input('ADZUNA'), name: 'Keys missing', extraSources: ['JSEARCH'] },
    });
    const res = await t.gql(RUN, { id: made.data?.createSavedSearch.id });
    expect(res.errors?.[0]?.extensions?.['apiCode']).toBe('ADZUNA_KEY_MISSING');
  });

  it('says when Adzuna turns the key down', async () => {
    await t.gql(SAVE_ADZUNA, { value: 'app123:key4567890' });
    adzunaStatus = 401;
    const res = await t.gql(SYNC, { input: input('ADZUNA') });
    expect(res.errors?.[0]?.extensions?.['apiCode']).toBe('ADZUNA_KEY_REJECTED');
  });
});

describe('Only the boards that have jobs in the countries you picked', () => {
  let t: TestApp;
  const SYNC_WARN = /* GraphQL */ `
    mutation Sync($input: SyncJobsInput!) {
      syncJobs(input: $input) {
        fetched
        created
        hasMore
        warnings
        bySource {
          source
          skipped
          hasMore
        }
      }
    }
  `;
  type Result = {
    syncJobs: {
      fetched: number;
      created: number;
      hasMore: boolean;
      warnings: string[];
      bySource: { source: string; skipped: string | null; hasMore: boolean }[] | null;
    };
  };
  const search = (over: Record<string, unknown>) => ({
    titles: ['Backend Developer'],
    maxAgeDays: 7,
    pageSize: 25,
    maxPages: 1,
    onlyNew: true,
    ...over,
  });

  beforeAll(async () => {
    server.listen({ onUnhandledFrame: 'bypass' });
    t = await createTestApp({ ADZUNA_API_URL: AZ_URL });
  });
  afterAll(async () => {
    await t.app.close();
    server.close();
  });
  beforeEach(async () => {
    adzunaCalls = [];
    adzunaStatus = 200;
    adzunaPath = '';
    await resetDatabase(t.prisma);
    await seedTestUsers(t.prisma);
  });

  it('says no board covers Bahrain when only the no-key boards could run', async () => {
    const res = await t.gql(SYNC_WARN, {
      input: search({
        source: 'ARBEITSAGENTUR',
        extraSources: ['ARBEITNOW'],
        countryCodes: ['BH'],
      }),
    });
    expect(res.errors?.[0]?.extensions?.['apiCode']).toBe('NO_BOARD_FOR_COUNTRY');
    expect(await t.prisma.job.count()).toBe(0);
  });

  it('leaves Arbeitnow out for Bahrain and the UK, and Adzuna searches the UK', async () => {
    await t.gql(SAVE_ADZUNA, { value: 'app123:key4567890' });
    const res = await t.gql<Result>(SYNC_WARN, {
      input: search({ source: 'ARBEITNOW', extraSources: ['ADZUNA'], countryCodes: ['BH', 'UK'] }),
    });
    expect(res.errors).toBeUndefined();
    expect(adzunaPath).toBe('gb');
    expect(res.data?.syncJobs.warnings).toContain(
      'Searching without a key only covers Germany and nearby countries.',
    );
    expect(await t.prisma.job.count({ where: { source: 'ARBEITNOW' } })).toBe(0);
  });

  it('keeps every board when one of the countries is near Germany', async () => {
    await t.gql(SAVE_ADZUNA, { value: 'app123:key4567890' });
    const res = await t.gql<Result>(SYNC_WARN, {
      input: search({ source: 'ARBEITNOW', extraSources: ['ADZUNA'], countryCodes: ['BH', 'AT'] }),
    });
    expect(res.errors).toBeUndefined();
    expect(adzunaPath).toBe('at');
    expect(res.data?.syncJobs.warnings).toEqual([]);
    expect(res.data?.syncJobs.hasMore).toBe(false);
    expect(res.data?.syncJobs.bySource).toEqual([
      { source: 'ARBEITNOW', skipped: null, hasMore: false },
      { source: 'ADZUNA', skipped: null, hasMore: false },
    ]);
  });
});
