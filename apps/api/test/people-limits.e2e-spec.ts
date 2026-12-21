import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiKeysService } from '../src/api-keys/api-keys.service';
import { PageError } from '../src/job-page/safe-fetch';
import { JobRunnerService } from '../src/outbox/job-runner.service';
import { parseRobots } from '../src/people/robots';
import { SiteCache } from '../src/people/site-cache.service';
import { SiteReader } from '../src/people/site-reader.service';
import type { TestApp } from './helpers';
import { createTestApp, resetDatabase, seedTestUsers } from './helpers';

const ADD = `mutation ($input: AddContactInput!) { addContact(input: $input) { id } }`;
const DRAFT = `query ($input: OutreachDraftInput!) {
  outreachDraft(input: $input) { aiLeftToday aiDailyLimit } }`;
const IMPROVE = `mutation ($input: OutreachDraftInput!) {
  improveOutreachDraft(input: $input) { subject aiLeftToday } }`;
const FIND = `mutation ($jobId: ID!) { findPeople(jobId: $jobId) { jobId } }`;
const STATUS = `query ($jobId: ID!) { jobPeople(jobId: $jobId) { search { status } } }`;
const SET_SITE = `mutation ($jobId: ID!, $website: String!) {
  setCompanyWebsite(jobId: $jobId, website: $website) { website } }`;
const ROLLOUT = `mutation { updateAppSettings(input: { peopleRollout: EVERYONE }) { peopleRollout } }`;

type Res = { errors?: { extensions?: Record<string, unknown> }[] };
const codeOf = (res: Res) => res.errors?.[0]?.extensions?.['apiCode'];

const SITE: Record<string, string> = {
  'https://acme.de/': '<a href="/team">Team</a>',
  'https://acme.de/team': '<h3>Anna Schmidt</h3><p>Head of Engineering</p>',
};

describe('People Intelligence › limits (H3 daily AI, M2 searches and sites)', () => {
  let t: TestApp;
  let companyId: number;
  let fetched: string[];
  let aiCalls: number;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.app.close();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    delete process.env['PEOPLE_AI_DAILY_LIMIT'];
    delete process.env['PEOPLE_SEARCHES_PER_HOUR'];
  });
  beforeEach(async () => {
    await resetDatabase(t.prisma);
    await seedTestUsers(t.prisma);
    // These tests fake Claude's answers; new accounts start on Gemini.
    await t.prisma.user.updateMany({ data: { aiProvider: 'ANTHROPIC' } });
    companyId = (await t.prisma.company.create({ data: { name: 'Acme GmbH' } })).id;
    fetched = [];
    aiCalls = 0;
    const reader = t.app.get(SiteReader);
    vi.spyOn(reader, 'robots').mockResolvedValue(parseRobots(''));
    vi.spyOn(reader, 'mx').mockResolvedValue(true);
    vi.spyOn(reader, 'pause').mockResolvedValue();
    vi.spyOn(reader, 'page').mockImplementation((url: string) => {
      fetched.push(url);
      const html = SITE[url];
      if (html === undefined) return Promise.reject(new PageError('PAGE_UNREACHABLE', 404));
      return Promise.resolve({ html, url });
    });
  });

  const job = async (n: number, userId = 1) => {
    const row = await t.prisma.job.create({
      data: { source: 'MANUAL', title: `Dev ${n}`, companyId, postedAt: new Date() },
    });
    await t.prisma.userJob.create({ data: { userId, jobId: row.id } });
    return row.id;
  };

  const withAi = () => {
    vi.spyOn(t.app.get(ApiKeysService), 'aiKey').mockResolvedValue({ key: 'sk-test', model: null });
    const realFetch = globalThis.fetch;
    vi.spyOn(globalThis, 'fetch').mockImplementation((url, init) => {
      const address = url instanceof Request ? url.url : url.toString();
      if (!address.includes('api.anthropic.com')) return realFetch(url, init);
      aiCalls++;
      const text = 'Subject: Hello\n\nHello Anna Schmidt,\nThanks.\nAda';
      return Promise.resolve(Response.json({ content: [{ type: 'text', text }] }));
    });
  };

  const contactOn = async (jobId: string) => {
    const res = await t.gql<{ addContact: { id: number } }>(ADD, {
      input: { jobId, name: 'Anna Schmidt', url: 'https://acme.de/team' },
    });
    return res.data!.addContact.id;
  };

  it('stops "Improve with my AI key" at the daily limit and says how many are left', async () => {
    process.env['PEOPLE_AI_DAILY_LIMIT'] = '3';
    withAi();
    const jobId = await job(1);
    const input = { jobId, contactId: await contactOn(jobId) };

    const before = await t.gql<{ outreachDraft: { aiLeftToday: number; aiDailyLimit: number } }>(
      DRAFT,
      { input },
    );
    expect(before.data?.outreachDraft).toEqual({ aiLeftToday: 3, aiDailyLimit: 3 });

    const left: number[] = [];
    for (let i = 0; i < 3; i++) {
      const res = await t.gql<{ improveOutreachDraft: { aiLeftToday: number } }>(IMPROVE, {
        input,
      });
      expect(res.errors).toBeUndefined();
      left.push(res.data!.improveOutreachDraft.aiLeftToday);
    }
    expect(left).toEqual([2, 1, 0]);

    const over = await t.gql(IMPROVE, { input });
    expect(codeOf(over)).toBe('AI_DAILY_LIMIT');
    expect(over.errors?.[0]?.extensions?.['apiParams']).toEqual({ limit: 3 });
    expect(aiCalls).toBe(3);
  });

  it('counts safely: 15 calls in one request, or 15 requests at the same moment', async () => {
    process.env['PEOPLE_AI_DAILY_LIMIT'] = '5';
    withAi();
    const jobId = await job(1);
    const input = { jobId, contactId: await contactOn(jobId) };
    // One request with 15 aliases (the most the API allows).
    const fields = Array.from(
      { length: 15 },
      (_, i) => `a${i}: improveOutreachDraft(input: $input) { aiLeftToday }`,
    ).join('\n');
    const one = await t.gql(`mutation ($input: OutreachDraftInput!) { ${fields} }`, { input });
    expect(codeOf(one)).toBe('AI_DAILY_LIMIT');
    expect(aiCalls).toBe(5);

    // A new day's window, then 15 separate requests at once.
    await t.prisma.peopleUsage.deleteMany();
    aiCalls = 0;
    const all = await Promise.all(Array.from({ length: 15 }, () => t.gql(IMPROVE, { input })));
    expect(all.filter((res) => res.errors === undefined)).toHaveLength(5);
    expect(all.filter((res) => codeOf(res) === 'AI_DAILY_LIMIT')).toHaveLength(10);
    expect(aiCalls).toBe(5);
    const row = await t.prisma.peopleUsage.findFirstOrThrow({ where: { kind: 'AI_IMPROVE' } });
    expect(row.count).toBe(5);
  });

  it('keeps the AI count per user', async () => {
    process.env['PEOPLE_AI_DAILY_LIMIT'] = '1';
    withAi();
    await t.gql(ROLLOUT);
    const mine = await job(1);
    const theirs = await job(2, 2);
    const input = { jobId: mine, contactId: await contactOn(mine) };
    expect((await t.gql(IMPROVE, { input })).errors).toBeUndefined();
    expect(codeOf(await t.gql(IMPROVE, { input }))).toBe('AI_DAILY_LIMIT');
    const other = await t.asUser<{ addContact: { id: number } }>(ADD, {
      input: { jobId: theirs, name: 'Tom Weber', url: 'https://acme.de/team' },
    });
    const res = await t.asUser(IMPROVE, {
      input: { jobId: theirs, contactId: other.data!.addContact.id },
    });
    expect(res.errors).toBeUndefined();
  });

  it('limits new searches per hour; asking again for a running search is free', async () => {
    process.env['PEOPLE_SEARCHES_PER_HOUR'] = '2';
    const one = await job(1);
    const two = await job(2);
    const three = await job(3);
    expect((await t.gql(FIND, { jobId: one })).errors).toBeUndefined();
    expect((await t.gql(FIND, { jobId: two })).errors).toBeUndefined();
    const over = await t.gql(FIND, { jobId: three });
    expect(codeOf(over)).toBe('PEOPLE_SEARCH_LIMIT');
    expect(await t.prisma.peopleSearch.count({ where: { jobId: three } })).toBe(0);
    // A search that is still waiting: asking again is not a new search and is not counted.
    await t.prisma.peopleSearch.upsert({
      where: { userId_jobId: { userId: 1, jobId: one } },
      create: { userId: 1, jobId: one, status: 'QUEUED' },
      update: { status: 'QUEUED' },
    });
    expect((await t.gql(FIND, { jobId: one })).errors).toBeUndefined();
  });

  it('reads a company site once for two users, then reuses the pages for 7 days', async () => {
    await t.gql(ROLLOUT);
    const mine = await job(1);
    const theirs = await job(2, 2);
    await t.gql(SET_SITE, { jobId: mine, website: 'acme.de' });
    await t.asUser(SET_SITE, { jobId: theirs, website: 'acme.de' });

    await t.gql(FIND, { jobId: mine });
    await t.app.get(JobRunnerService).drain();
    const afterFirst = fetched.length;
    await t.asUser(FIND, { jobId: theirs });
    await t.app.get(JobRunnerService).drain();

    expect(fetched.filter((u) => u === 'https://acme.de/team')).toHaveLength(1);
    expect(fetched.length).toBe(afterFirst);
    // Both users got the person, each as their own contact.
    expect(await t.prisma.contact.count({ where: { name: 'Anna Schmidt' } })).toBe(2);
    // No user data in the shared page cache, and the lease is given back.
    const page = await t.prisma.companySitePage.findUniqueOrThrow({
      where: { url: 'https://acme.de/team' },
    });
    expect(page).toMatchObject({ host: 'acme.de', outcome: 'READ' });
    expect(Object.keys(page).sort()).toEqual(
      ['finalUrl', 'host', 'html', 'outcome', 'readAt', 'url'].sort(),
    );
    const site = await t.prisma.companySite.findUniqueOrThrow({ where: { host: 'acme.de' } });
    expect(site.lockedUntil).toBeNull();
  });

  it('waits while another search holds the site, and goes ahead once its lease runs out', async () => {
    const jobId = await job(1);
    await t.gql(SET_SITE, { jobId, website: 'acme.de' });
    const cache = t.app.get(SiteCache);
    const now = new Date();
    expect(await cache.lock('acme.de', now, new Date(now.getTime() + 60_000))).toBe(true);
    // A second lock is refused while the first holds it.
    expect(await cache.lock('acme.de', now, new Date(now.getTime() + 60_000))).toBe(false);

    await t.gql(FIND, { jobId });
    await t.app.get(JobRunnerService).drain();
    expect(fetched).toEqual([]);
    const status = await t.gql<{ jobPeople: { search: { status: string } } }>(STATUS, { jobId });
    expect(['QUEUED', 'RUNNING']).toContain(status.data?.jobPeople.search.status);

    // The other search crashed: its lease ran out. The retry reads the site.
    await t.prisma.companySite.update({
      where: { host: 'acme.de' },
      data: { lockedUntil: new Date(Date.now() - 1000) },
    });
    await t.prisma.backgroundJob.updateMany({ data: { runAt: new Date() } });
    await t.app.get(JobRunnerService).drain();
    const done = await t.gql<{ jobPeople: { search: { status: string } } }>(STATUS, { jobId });
    expect(done.data?.jobPeople.search.status).toBe('DONE');
    expect(fetched).toContain('https://acme.de/team');
  });
});
