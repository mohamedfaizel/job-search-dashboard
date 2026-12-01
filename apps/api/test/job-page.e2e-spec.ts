import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as SafeFetch from '../src/job-page/safe-fetch';
import type { TestApp } from './helpers';
import { createTestApp, resetDatabase, seedTestUsers } from './helpers';

// The real reader opens the web; here each link gets a page from this table.
const pages = new Map<string, string>();
vi.mock('../src/job-page/safe-fetch', async (load) => {
  const real = await load<typeof SafeFetch>();
  return {
    ...real,
    fetchPage: (link: string) => {
      const url = real.checkLink(link).toString();
      const html = pages.get(url);
      if (html === undefined) return Promise.reject(new real.PageError('PAGE_UNREACHABLE'));
      return Promise.resolve({ html, url });
    },
  };
});

const READ = `mutation ($url: String!) {
  readJobPage(url: $url) { title companyName url city countryCode workplace description via aiProblem }
}`;
const CREATE = `mutation ($input: CreateJobInput!) { createJob(input: $input) { id hasAd } }`;
const UNDO = `mutation ($id: ID!) { undoAddJob(id: $id) }`;

const posting = `<html><head><script type="application/ld+json">${JSON.stringify({
  '@type': 'JobPosting',
  title: 'Data Engineer',
  hiringOrganization: { name: 'Example GmbH' },
  jobLocation: { address: { addressLocality: 'Berlin', addressCountry: 'DE' } },
  description: '<p>Build pipelines.</p>',
})}</script></head><body></body></html>`;

describe('auto-add from a link', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.app.close();
  });
  beforeEach(async () => {
    await resetDatabase(t.prisma);
    await seedTestUsers(t.prisma);
    pages.clear();
  });

  it('reads the job info built into the page, with no AI', async () => {
    pages.set('https://careers.example.com/job/1', posting);
    const res = await t.asUser(READ, { url: 'https://careers.example.com/job/1' });
    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({
      readJobPage: {
        title: 'Data Engineer',
        companyName: 'Example GmbH',
        url: 'https://careers.example.com/job/1',
        city: 'Berlin',
        countryCode: 'DE',
        workplace: null,
        description: 'Build pipelines.',
        via: 'JOB_INFO',
        aiProblem: null,
      },
    });
  });

  it('reads the page itself without an AI key, and never reads blocked boards', async () => {
    pages.set(
      'https://jobs.example.org/2',
      `<html><head><title>Data Analyst (m/w/d) bei Nordlicht GmbH in Hamburg | Jobs</title></head><body><h1>Data Analyst (m/w/d)</h1>${'Hybrid. Some job text. '.repeat(40)}</body></html>`,
    );
    const free = await t.asUser<{ readJobPage: Record<string, unknown> }>(READ, {
      url: 'https://jobs.example.org/2',
    });
    expect(free.errors).toBeUndefined();
    expect(free.data!.readJobPage).toMatchObject({
      title: 'Data Analyst (m/w/d)',
      companyName: 'Nordlicht GmbH',
      city: 'Hamburg',
      workplace: 'HYBRID',
      via: 'PAGE',
      aiProblem: null,
    });

    const blocked = await t.asUser(READ, { url: 'https://www.linkedin.com/jobs/view/1' });
    expect(blocked.errors?.[0]?.extensions?.['apiCode']).toBe('BLOCKED_SITE');

    const local = await t.asUser(READ, { url: 'http://127.0.0.1/admin' });
    expect(local.errors?.[0]?.extensions?.['apiCode']).toBe('BAD_LINK');

    const anonymous = await t.anonymous(READ, { url: 'https://careers.example.com/job/1' });
    expect(anonymous.errors?.[0]?.message).toBe('Please log in');
  });

  it('undoes a job you just added, and only your own', async () => {
    const made = await t.asUser<{ createJob: { id: string; hasAd: boolean } }>(CREATE, {
      input: { title: 'Data Engineer', companyName: 'Example GmbH', description: 'Ad text' },
    });
    const id = made.data!.createJob.id;
    expect(made.data!.createJob.hasAd).toBe(true);

    const other = await t.gql(UNDO, { id });
    expect(other.errors?.[0]?.message).toBe(`Job ${id} not found`);

    expect((await t.asUser(UNDO, { id })).data).toEqual({ undoAddJob: true });
    expect(await t.prisma.job.count({ where: { id } })).toBe(0);
  });
});
