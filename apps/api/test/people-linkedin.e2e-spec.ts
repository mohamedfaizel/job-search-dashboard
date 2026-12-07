import type { MockInstance } from 'vitest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ANY_COMPANY, BlockKeys } from '../src/people/block-keys.service';
import type { BraveResult } from '../src/people/brave.client';
import { BraveClient, BraveError } from '../src/people/brave.client';
import type { TestApp } from './helpers';
import { createTestApp, resetDatabase, seedTestUsers } from './helpers';

const FIND = `mutation ($jobId: ID!) { findPeopleOnLinkedIn(jobId: $jobId) {
  people { name title url roleKind } left limit } }`;
const USAGE = `query { linkedInSearchUsage { left limit } }`;
const SAVE_KEY = `mutation ($value: String!) { saveApiKey(input: { kind: BRAVE, value: $value }) { kind } }`;
const TEST_KEY = `mutation { testApiKey(kind: BRAVE) { ok error } }`;
const ADD = `mutation ($input: AddContactInput!) { addContact(input: $input) { name } }`;
const ROLLOUT = `mutation { updateAppSettings(input: { peopleRollout: EVERYONE }) { peopleRollout } }`;

interface Found {
  findPeopleOnLinkedIn: {
    people: { name: string; title: string | null; url: string; roleKind: string }[];
    left: number;
    limit: number;
  };
}
type Res = { errors?: readonly { extensions?: Record<string, unknown> }[] };
const codeOf = (res: Res) => res.errors?.[0]?.extensions?.['apiCode'];

const RESULTS: BraveResult[] = [
  {
    title: 'Lea Probe – Software Engineer – Acme | LinkedIn',
    url: 'https://www.linkedin.com/in/lea',
  },
  {
    title: 'Anna Beispiel – Talent Acquisition Partner – Acme | LinkedIn',
    url: 'https://de.linkedin.com/in/anna',
  },
  {
    title: 'Jonas Muster - Head of Engineering | LinkedIn',
    url: 'https://www.linkedin.com/in/jonas',
  },
  { title: 'Acme GmbH | LinkedIn', url: 'https://www.linkedin.com/company/acme' },
];

describe('People › Find automatically (Brave, your own key)', () => {
  let t: TestApp;
  let companyId: number;
  let search: MockInstance<BraveClient['search']>;

  beforeAll(async () => {
    t = await createTestApp();
    // No real Brave in tests.
    search = vi.spyOn(t.app.get(BraveClient), 'search');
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
    search.mockResolvedValue(RESULTS);
  });

  const job = async (userId = 1) => {
    const row = await t.prisma.job.create({
      data: { source: 'MANUAL', title: 'Backend Developer', companyId, postedAt: new Date() },
    });
    await t.prisma.userJob.create({ data: { userId, jobId: row.id } });
    return row.id;
  };

  it('needs your own Brave key and asks nothing without one', async () => {
    const res = await t.gql(FIND, { jobId: await job() });
    expect(codeOf(res)).toBe('BRAVE_KEY_MISSING');
    expect(search).not.toHaveBeenCalled();
  });

  it('shows LinkedIn profiles, most relevant role first, and saves nothing', async () => {
    await t.gql(SAVE_KEY, { value: 'brave-test-key-1' });
    const jobId = await job();
    const res = await t.gql<Found>(FIND, { jobId });
    expect(res.errors).toBeUndefined();
    expect(res.data!.findPeopleOnLinkedIn).toEqual({
      people: [
        {
          name: 'Jonas Muster',
          title: 'Head of Engineering',
          url: 'https://www.linkedin.com/in/jonas',
          roleKind: 'HIRING_LEAD',
        },
        {
          name: 'Anna Beispiel',
          title: 'Talent Acquisition Partner – Acme',
          url: 'https://de.linkedin.com/in/anna',
          roleKind: 'RECRUITER',
        },
        {
          name: 'Lea Probe',
          title: 'Software Engineer – Acme',
          url: 'https://www.linkedin.com/in/lea',
          roleKind: 'OTHER',
        },
      ],
      left: 9,
      limit: 10,
    });
    const [key, query] = search.mock.calls[0]!;
    expect(key).toBe('brave-test-key-1');
    expect(query).toContain('"Acme"');
    expect(await t.prisma.contact.count()).toBe(0);
    expect(await t.prisma.peopleSearch.count()).toBe(0);
    expect((await t.gql(USAGE)).data).toEqual({ linkedInSearchUsage: { left: 9, limit: 10 } });
  });

  it('a ticked person is saved as added by you, then left out of the next search', async () => {
    await t.gql(SAVE_KEY, { value: 'brave-test-key-1' });
    const jobId = await job();
    const add = await t.gql(ADD, {
      input: {
        jobId,
        name: 'Anna Beispiel',
        title: 'Talent Acquisition Partner',
        url: 'https://de.linkedin.com/in/anna',
        note: 'From a search result',
      },
    });
    expect(add.errors).toBeUndefined();
    // Jonas is on the "do not contact" list for this company.
    const keys = t.app.get(BlockKeys);
    const [hash] = keys.forLookup({ email: null, nameKey: 'jonas muster' }, [
      companyId,
      ANY_COMPANY,
    ]);
    await t.prisma.contactSuppression.create({
      data: { userId: 1, keyHash: hash!, reason: 'USER' },
    });
    const res = await t.gql<Found>(FIND, { jobId });
    expect(res.data!.findPeopleOnLinkedIn.people.map((p) => p.name)).toEqual(['Lea Probe']);
    const evidence = await t.prisma.contactEvidence.findFirstOrThrow({});
    expect(evidence).toMatchObject({
      source: 'USER_ADDED',
      url: 'https://de.linkedin.com/in/anna',
    });
  });

  it('stops at the daily limit, before asking Brave', async () => {
    await t.gql(SAVE_KEY, { value: 'brave-test-key-1' });
    const jobId = await job();
    search.mockResolvedValue([]);
    for (let i = 0; i < 10; i++) {
      expect((await t.gql<Found>(FIND, { jobId })).data!.findPeopleOnLinkedIn.people).toEqual([]);
    }
    const res = await t.gql(FIND, { jobId });
    expect(codeOf(res)).toBe('WEB_SEARCH_DAILY_LIMIT');
    expect(res.errors?.[0]?.extensions?.['apiParams']).toEqual({ limit: 10 });
    expect(search).toHaveBeenCalledTimes(10);
  });

  it('turns Brave problems into codes the screens translate', async () => {
    await t.gql(SAVE_KEY, { value: 'brave-test-key-1' });
    const jobId = await job();
    const cases = [
      ['KEY_INVALID', 'BRAVE_KEY_REJECTED'],
      ['NO_CREDITS', 'BRAVE_NO_CREDITS'],
      ['BUSY', 'BRAVE_BUSY'],
      ['UNREACHABLE', 'BRAVE_BUSY'],
    ] as const;
    for (const [problem, code] of cases) {
      search.mockRejectedValueOnce(new BraveError(problem));
      expect(codeOf(await t.gql(FIND, { jobId }))).toBe(code);
    }
    search.mockRejectedValueOnce(new Error('bug'));
    expect((await t.gql(FIND, { jobId })).errors).toBeDefined();
  });

  it('only works on your own jobs, and only when People is on for you', async () => {
    await t.gql(SAVE_KEY, { value: 'brave-test-key-1' });
    const theirs = await job(2);
    expect(codeOf(await t.gql(FIND, { jobId: theirs }))).toBe('JOB_NOT_FOUND');
    // People is for admins by default: a normal user is refused before anything else.
    expect(codeOf(await t.asUser(FIND, { jobId: theirs }))).toBe('PEOPLE_DISABLED');
    expect(codeOf(await t.asUser(USAGE))).toBe('PEOPLE_DISABLED');
    expect((await t.gql(ROLLOUT)).errors).toBeUndefined();
    expect(codeOf(await t.asUser(FIND, { jobId: theirs }))).toBe('BRAVE_KEY_MISSING');
    expect(search).not.toHaveBeenCalled();
  });

  it('tests a key with one small search', async () => {
    await t.gql(SAVE_KEY, { value: 'brave-test-key-1' });
    expect((await t.gql(TEST_KEY)).data).toEqual({ testApiKey: { ok: true, error: null } });
    expect(search).toHaveBeenLastCalledWith('brave-test-key-1', 'Job Search Hunter', 1);
    search.mockRejectedValueOnce(new BraveError('KEY_INVALID'));
    expect((await t.gql(TEST_KEY)).data).toEqual({
      testApiKey: { ok: false, error: 'Brave does not accept this key.' },
    });
    search.mockRejectedValueOnce(new Error('bug'));
    expect((await t.gql(TEST_KEY)).data).toEqual({
      testApiKey: { ok: false, error: 'Brave did not answer. Try again later.' },
    });
  });
});
