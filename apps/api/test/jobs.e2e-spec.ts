import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { MappedJob } from '../src/jobhunter/jobhunter.mapper';
import { JobsService } from '../src/jobs/jobs.service';
import type { TestApp } from './helpers';
import { createTestApp, resetDatabase, seedTestUsers } from './helpers';

const CREATE_JOB = /* GraphQL */ `
  mutation CreateJob($input: CreateJobInput!) {
    createJob(input: $input) {
      id
      title
      source
      applicationStatus
      company {
        name
      }
    }
  }
`;

const JOBS_PAGE = /* GraphQL */ `
  query JobsPage($filter: JobFilterInput, $sort: JobSortInput, $page: Int, $pageSize: Int) {
    jobsPage(filter: $filter, sort: $sort, page: $page, pageSize: $pageSize) {
      total
      page
      pageSize
      items {
        title
        salaryMaxUsd
        company {
          name
        }
      }
    }
  }
`;

interface JobsPageData {
  jobsPage: { total: number; items: { title: string; salaryMaxUsd: number | null }[] };
}

describe('Jobs GraphQL API', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.app.close();
  });
  beforeEach(async () => {
    await resetDatabase(t.prisma);
    // Statuses belong to real users, so the minted sessions need matching rows.
    await seedTestUsers(t.prisma);
  });

  async function addJob(input: Record<string, unknown>) {
    const res = await t.gql<{ createJob: { id: string } }>(CREATE_JOB, { input });
    expect(res.errors).toBeUndefined();
    return res.data!.createJob.id;
  }

  it('adds a job by hand', async () => {
    const res = await t.gql(CREATE_JOB, {
      input: { title: 'Frontend Engineer', companyName: 'Acme', skills: ['react'] },
    });
    expect(res.data).toEqual({
      createJob: {
        id: expect.any(String),
        title: 'Frontend Engineer',
        source: 'MANUAL',
        applicationStatus: 'NONE',
        company: { name: 'Acme' },
      },
    });
  });

  it('warns before adding the same job twice, and adds it anyway when asked', async () => {
    const first = await addJob({
      title: 'Frontend Engineer',
      companyName: 'Acme',
      url: 'https://acme.example/jobs/1',
    });
    const extensionsOf = (res: { errors?: { extensions?: Record<string, unknown> }[] }) =>
      res.errors?.[0]?.extensions;

    // Same title and company, in other letter case.
    const again = await t.gql(CREATE_JOB, {
      input: { title: 'frontend engineer', companyName: 'ACME' },
    });
    expect(extensionsOf(again)).toMatchObject({
      apiCode: 'JOB_ALREADY_LISTED',
      apiParams: { id: first, title: 'Frontend Engineer', company: 'Acme' },
    });
    // The same link, under another title.
    const sameLink = await t.gql(CREATE_JOB, {
      input: { title: 'FE Dev', companyName: 'Other', url: 'https://acme.example/jobs/1' },
    });
    expect(extensionsOf(sameLink)?.['apiCode']).toBe('JOB_ALREADY_LISTED');

    // Someone else's list doesn't count.
    const other = await t.asUser(CREATE_JOB, {
      input: { title: 'Frontend Engineer', companyName: 'Acme' },
    });
    expect(other.errors).toBeUndefined();

    await addJob({ title: 'Frontend Engineer', companyName: 'Acme', allowDuplicate: true });
    expect(await t.prisma.job.count({ where: { title: 'Frontend Engineer' } })).toBe(3);
  });

  it('rejects invalid input with a readable message', async () => {
    const res = await t.gql(CREATE_JOB, {
      input: { title: '', companyName: 'Acme', url: 'not a url' },
    });
    expect(res.errors?.[0]?.message).toContain('title should not be empty');
    expect(res.errors?.[0]?.message).toContain('url must be a URL address');
  });

  it('rejects a minimum salary above the maximum', async () => {
    const res = await t.gql(CREATE_JOB, {
      input: { title: 'Dev', companyName: 'Acme', salaryMinUsd: 200_000, salaryMaxUsd: 100_000 },
    });
    expect(res.errors?.[0]?.message).toContain('salaryMinUsd cannot be greater');
  });

  it('filters by search text, skills and workplace', async () => {
    await addJob({
      title: 'React Developer',
      companyName: 'Acme',
      skills: ['react'],
      workplace: 'REMOTE',
    });
    await addJob({
      title: 'Vue Developer',
      companyName: 'Beta',
      skills: ['vue'],
      workplace: 'REMOTE',
    });
    await addJob({
      title: 'React Native Dev',
      companyName: 'Gamma',
      skills: ['react'],
      workplace: 'ONSITE',
    });

    const res = await t.gql<JobsPageData>(JOBS_PAGE, {
      filter: { search: 'developer', skills: ['react'], workplaces: ['REMOTE'] },
    });
    expect(res.data?.jobsPage.total).toBe(1);
    expect(res.data?.jobsPage.items[0]?.title).toBe('React Developer');
  });

  it('sorts by salary with missing salaries last', async () => {
    await addJob({ title: 'Low', companyName: 'A', salaryMaxUsd: 50_000 });
    await addJob({ title: 'None', companyName: 'B' });
    await addJob({ title: 'High', companyName: 'C', salaryMaxUsd: 200_000 });

    const desc = await t.gql<JobsPageData>(JOBS_PAGE, {
      sort: { field: 'SALARY', direction: 'DESC' },
    });
    expect(desc.data?.jobsPage.items.map((j) => j.title)).toEqual(['High', 'Low', 'None']);

    const asc = await t.gql<JobsPageData>(JOBS_PAGE, {
      sort: { field: 'SALARY', direction: 'ASC' },
    });
    expect(asc.data?.jobsPage.items.map((j) => j.title)).toEqual(['Low', 'High', 'None']);
  });

  it('paginates', async () => {
    for (const title of ['A', 'B', 'C']) await addJob({ title, companyName: 'Acme' });

    const res = await t.gql<JobsPageData>(JOBS_PAGE, {
      sort: { field: 'TITLE', direction: 'ASC' },
      page: 2,
      pageSize: 2,
    });
    expect(res.data?.jobsPage.total).toBe(3);
    expect(res.data?.jobsPage.items.map((j) => j.title)).toEqual(['C']);
  });

  it('updates the application status', async () => {
    const id = await addJob({ title: 'Dev', companyName: 'Acme' });
    const res = await t.gql<{ updateJobStatus: { applicationStatus: string } }>(
      `mutation ($id: ID!) { updateJobStatus(id: $id, status: APPLIED) { applicationStatus } }`,
      { id },
    );
    expect(res.data?.updateJobStatus.applicationStatus).toBe('APPLIED');

    const missing = await t.gql(`mutation { updateJobStatus(id: "nope", status: APPLIED) { id } }`);
    expect(missing.errors?.[0]?.message).toContain('not found');
  });

  it('lists distinct values for the column filters', async () => {
    await addJob({
      title: 'A',
      companyName: 'Acme',
      skills: ['react', 'node'],
      city: 'Berlin',
      language: 'DE',
    });
    await addJob({ title: 'B', companyName: 'Beta', skills: ['react'], city: 'Aachen' });

    const res = await t.gql<{ jobFilterOptions: Record<string, string[]> }>(
      `{ jobFilterOptions { companies skills cities languages } }`,
    );
    expect(res.data?.jobFilterOptions).toEqual({
      companies: ['Acme', 'Beta'],
      skills: ['node', 'react'],
      cities: ['Aachen', 'Berlin'],
      // Stored in lower case, the way JobHunter sends it.
      languages: ['de'],
    });
  });

  it('shows each user only the jobs they added or imported', async () => {
    await addJob({ title: 'Admin job', companyName: 'Acme', skills: ['go'] });
    const res = await t.asUser<{ createJob: { id: string } }>(CREATE_JOB, {
      input: { title: 'User job', companyName: 'Beta', skills: ['react'] },
    });
    const adminJob = (await t.prisma.job.findFirstOrThrow({ where: { title: 'Admin job' } })).id;

    const page = await t.asUser<JobsPageData>(JOBS_PAGE);
    expect(page.data!.jobsPage.items.map((job) => job.title)).toEqual(['User job']);
    expect(page.data!.jobsPage.total).toBe(1);

    // Someone else's job can't be opened or acted on, even with its id.
    const open = await t.asUser(`query ($id: ID!) { job(id: $id) { id } }`, { id: adminJob });
    expect(open.errors?.[0]?.message).toMatch(/not found/);
    const move = await t.asUser(
      `mutation ($id: ID!) { updateJobStatus(id: $id, status: APPLIED) { id } }`,
      { id: adminJob },
    );
    expect(move.errors?.[0]?.message).toMatch(/not found/);

    // The filters offer only values from your own jobs.
    const options = await t.asUser<{ jobFilterOptions: Record<string, string[]> }>(
      `{ jobFilterOptions { companies skills } }`,
    );
    expect(options.data!.jobFilterOptions).toEqual({ companies: ['Beta'], skills: ['react'] });
    expect(res.errors).toBeUndefined();
  });

  it('saves a job two users import once, and counts it as new for each of them', async () => {
    const jobs = t.app.get(JobsService);
    const posting: MappedJob = {
      company: { name: 'Acme', domain: null, logoUrl: null },
      job: {
        externalId: 'jh-1',
        source: 'JOBHUNTER',
        title: 'Frontend Engineer',
        postedAt: new Date('2026-11-01'),
      },
    };

    expect(await jobs.upsertMany([posting], 1)).toEqual({ created: 1, updated: 0, merged: 0 });
    expect(await jobs.upsertMany([posting], 1)).toEqual({ created: 0, updated: 1, merged: 0 });
    // New on the user's list, though the admin saved it first.
    expect(await jobs.upsertMany([posting], 2)).toEqual({ created: 1, updated: 0, merged: 0 });

    expect(await t.prisma.job.count()).toBe(1);
    expect(await t.prisma.userJob.count()).toBe(2);
    const page = await t.asUser<JobsPageData>(JOBS_PAGE);
    expect(page.data!.jobsPage.items.map((job) => job.title)).toEqual(['Frontend Engineer']);
  });

  describe('posted dates and duplicate jobs', () => {
    const now = new Date('2026-12-29T12:00:00Z');
    const posting = (
      externalId: string,
      job: Partial<MappedJob['job']> = {},
      company = 'Zalando SE',
    ): MappedJob => ({
      company: { name: company, domain: null, logoUrl: null },
      job: {
        externalId,
        source: 'JOBHUNTER',
        title: 'Frontend Developer (m/w/d)',
        city: 'Berlin',
        url: `https://jobs.example.com/${externalId}`,
        postedAt: new Date('2026-12-28T08:00:00Z'),
        ...job,
      },
    });

    it('keeps the first posted date when a board sends the job again', async () => {
      const jobs = t.app.get(JobsService);
      await jobs.upsertMany([posting('jh-1')], 1);
      // The board had no date this time, so the mapper gave "now".
      await jobs.upsertMany([posting('jh-1', { postedAt: now, title: 'Frontend Dev' })], 1);
      const saved = await t.prisma.job.findUniqueOrThrow({ where: { externalId: 'jh-1' } });
      expect(saved.postedAt.toISOString()).toBe('2026-12-28T08:00:00.000Z');
      expect(saved.title).toBe('Frontend Dev');
    });

    it('leaves out postings older than the "Posted" days', async () => {
      const jobs = t.app.get(JobsService);
      const result = await jobs.upsertMany(
        [posting('jh-new'), posting('jh-old', { postedAt: new Date('2025-12-01'), city: 'Köln' })],
        1,
        { maxAgeDays: 3, now },
      );
      expect(result).toEqual({ created: 1, updated: 0, merged: 0, tooOld: 1 });
      expect(await t.prisma.job.count()).toBe(1);
      expect(
        await jobs.upsertMany([posting('jh-old2', { postedAt: new Date('2025-01-01') })], 1, {
          maxAgeDays: 3,
          now,
        }),
      ).toEqual({ created: 0, updated: 0, merged: 0, tooOld: 1 });
    });

    it('leaves out postings in a language the search did not ask for', async () => {
      const jobs = t.app.get(JobsService);
      const result = await jobs.upsertMany(
        [
          posting('jh-en', { language: 'en' }),
          posting('jh-fr', { language: 'fr', city: 'Paris' }),
          // Too short to tell: kept.
          posting('jh-unknown', { language: null, city: 'Hamburg' }),
        ],
        1,
        { languages: ['EN', 'de'] },
      );
      expect(result).toEqual({ created: 2, updated: 0, merged: 0, otherLanguage: 1 });
      expect(
        await jobs.upsertMany([posting('jh-fr2', { language: 'fr' })], 1, { languages: ['en'] }),
      ).toEqual({ created: 0, updated: 0, merged: 0, otherLanguage: 1 });
    });

    it('saves a repost from the same aggregator once', async () => {
      const jobs = t.app.get(JobsService);
      await jobs.upsertMany([posting('jh-1')], 1);
      expect(await jobs.upsertMany([posting('jh-2', {}, 'Zalando')], 2)).toEqual({
        created: 0,
        updated: 0,
        merged: 1,
      });
      expect(await t.prisma.job.count()).toBe(1);
      // The second user still gets the job on their list.
      expect(await t.prisma.userJob.count({ where: { userId: 2 } })).toBe(1);
    });

    it('matches a job by its link and notes the other board', async () => {
      const jobs = t.app.get(JobsService);
      await jobs.upsertMany([posting('jh-1', { provider: 'indeed' })], 1);
      await jobs.upsertMany(
        [
          posting('tj-1', {
            source: 'THEJOBSAPI',
            provider: 'stepstone',
            title: 'Web Engineer',
            url: 'https://www.jobs.example.com/jh-1/',
          }),
        ],
        1,
      );
      const saved = await t.prisma.job.findUniqueOrThrow({ where: { externalId: 'jh-1' } });
      expect(saved.alsoOn).toEqual(['stepstone']);
      expect(await t.prisma.job.count()).toBe(1);
    });

    it('saves the same job from two boards in one fetch once, with both boards', async () => {
      const jobs = t.app.get(JobsService);
      const result = await jobs.upsertMany(
        [
          posting('jh-1', { provider: 'indeed' }),
          posting('tj-1', { source: 'THEJOBSAPI', provider: 'stepstone', city: 'Berlin, DE' }),
          posting('tj-2', { source: 'THEJOBSAPI', provider: 'indeed' }),
        ],
        1,
      );
      expect(result).toEqual({ created: 1, updated: 0, merged: 2 });
      const saved = await t.prisma.job.findUniqueOrThrow({ where: { externalId: 'jh-1' } });
      expect(saved.alsoOn).toEqual(['stepstone']);
    });

    it('adds the board of a twin in one fetch to a job saved before', async () => {
      const jobs = t.app.get(JobsService);
      await jobs.upsertMany([posting('jh-1', { provider: 'indeed' })], 1);
      await jobs.upsertMany(
        [
          posting('jh-9', { provider: 'linkedin' }),
          posting('tj-1', { source: 'THEJOBSAPI', provider: 'xing' }),
        ],
        1,
      );
      const saved = await t.prisma.job.findUniqueOrThrow({ where: { externalId: 'jh-1' } });
      expect(saved.alsoOn).toEqual(['linkedin', 'xing']);
      expect(await t.prisma.job.count()).toBe(1);
    });

    it('keeps two openings on one company page apart', async () => {
      const jobs = t.app.get(JobsService);
      const board = { source: 'COMPANY_BOARD' as const, url: null };
      await jobs.upsertMany([posting('cb-1', board)], 1);
      await jobs.upsertMany([posting('cb-2', board)], 1);
      expect(await t.prisma.job.count()).toBe(2);
    });
  });

  it('filters by country and language', async () => {
    await addJob({ title: 'Berlin job', companyName: 'Acme', countryCode: 'de', language: 'de' });
    await addJob({
      title: 'Berlin, English ad',
      companyName: 'Acme',
      countryCode: 'DE',
      language: 'en',
    });
    await addJob({ title: 'London job', companyName: 'Beta', countryCode: 'GB', language: 'en' });

    const res = await t.gql<JobsPageData>(JOBS_PAGE, {
      filter: { countryCodes: ['DE'], languages: ['en'] },
    });
    expect(res.errors).toBeUndefined();
    expect(res.data?.jobsPage.items.map((job) => job.title)).toEqual(['Berlin, English ad']);
  });

  it('tags visa sponsorship from the description and filters by it', async () => {
    await addJob({
      title: 'Sponsors',
      companyName: 'Acme',
      description: 'We offer visa sponsorship and relocation support.',
    });
    await addJob({
      title: 'Says no',
      companyName: 'Beta',
      description: 'We cannot sponsor visas for this role.',
    });
    await addJob({ title: 'Silent', companyName: 'Gamma', description: 'Build React apps.' });

    const res = await t.gql<{ jobsPage: { items: { title: string; visa: string }[] } }>(
      `query { jobsPage(filter: { visas: [OFFERS, NOT_STATED] }, sort: { field: TITLE, direction: ASC }) { items { title visa } } }`,
    );
    expect(res.errors).toBeUndefined();
    expect(res.data?.jobsPage.items).toEqual([
      { title: 'Silent', visa: 'NOT_STATED' },
      { title: 'Sponsors', visa: 'OFFERS' },
    ]);
  });

  it('tags jobs saved before the visa tag existed', async () => {
    const id = await addJob({
      title: 'Old job',
      companyName: 'Acme',
      description: 'Visa sponsorship available.',
    });
    await t.prisma.job.update({ where: { id }, data: { visa: null } });

    const jobs = t.app.get(JobsService);
    expect(await jobs.backfillVisa()).toBe(1);
    expect((await t.prisma.job.findUniqueOrThrow({ where: { id } })).visa).toBe('OFFERS');
  });
});
