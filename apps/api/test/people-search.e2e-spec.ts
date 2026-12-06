import { createHash } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PageError } from '../src/job-page/safe-fetch';
import { JobRunnerService } from '../src/outbox/job-runner.service';
import { OutboxService } from '../src/outbox/outbox.service';
import { PEOPLE_SEARCH_JOB } from '../src/people/people-search.service';
import { parseRobots } from '../src/people/robots';
import { SiteReader } from '../src/people/site-reader.service';
import type { TestApp } from './helpers';
import { createTestApp, resetDatabase, seedTestUsers } from './helpers';

const FIND = `mutation ($jobId: ID!) { findPeople(jobId: $jobId) { search { status } } }`;
const PEOPLE = `query ($jobId: ID!) { jobPeople(jobId: $jobId) {
  search { status error }
  contacts { id name title email roleKind state roleRelevance evidenceConfidence freshness
    freshnessDays otherJobs possiblySame keptUntil
    evidence { source url quote quoteMatched } emailChecks { state url } } } }`;
const SET_STATE = `mutation ($input: SetContactStateInput!) { setContactState(input: $input) }`;
const ADD = `mutation ($input: AddContactInput!) { addContact(input: $input) {
  id name roleKind state evidenceConfidence emailChecks { state } } }`;
const ROLLOUT = `mutation ($input: UpdateAppSettingsInput!) { updateAppSettings(input: $input) { peopleRollout } }`;

interface Contact {
  id: number;
  name: string;
  title: string | null;
  email: string | null;
  roleKind: string;
  state: string;
  roleRelevance: string;
  evidenceConfidence: string;
  freshness: string;
  otherJobs: number;
  possiblySame: number;
  keptUntil: string | null;
  evidence: { source: string; url: string; quote: string; quoteMatched: boolean }[];
  emailChecks: { state: string; url: string }[];
}
interface People {
  jobPeople: { search: { status: string; error: string | null } | null; contacts: Contact[] };
}

const AD = [
  'Wir bieten spannende Projekte.',
  'Deine Ansprechpartnerin:',
  'Anna Schmidt',
  'Senior Recruiterin',
  'anna.schmidt@acme.de',
].join('\n');

type Code = { errors?: { extensions?: Record<string, unknown> }[] };
const codeOf = (res: Code) => res.errors?.[0]?.extensions?.['apiCode'];

describe('People Intelligence › people from the job ad', () => {
  let t: TestApp;
  let companyId: number;

  beforeAll(async () => {
    t = await createTestApp();
    // No real web in tests (company and job pages have their own test file): every page is
    // "not found", robots.txt allows all, and there are no mail-server lookups.
    const reader = t.app.get(SiteReader);
    vi.spyOn(reader, 'mx').mockResolvedValue(null);
    vi.spyOn(reader, 'robots').mockResolvedValue(parseRobots(''));
    vi.spyOn(reader, 'page').mockRejectedValue(new PageError('PAGE_UNREACHABLE', 404));
    vi.spyOn(reader, 'pause').mockResolvedValue();
  });
  afterAll(async () => {
    await t.app.close();
  });
  beforeEach(async () => {
    await resetDatabase(t.prisma);
    await seedTestUsers(t.prisma);
    companyId = (await t.prisma.company.create({ data: { name: 'Acme GmbH' } })).id;
  });

  /** A job on the given user's list (admin by default). */
  const job = async (description: string | null, userId = 1, n = 1) => {
    const row = await t.prisma.job.create({
      data: {
        source: 'MANUAL',
        title: `Frontend Developer ${n}`,
        companyId,
        url: `https://acme.de/jobs/${n}`,
        postedAt: new Date(),
        description,
      },
    });
    await t.prisma.userJob.create({ data: { userId, jobId: row.id } });
    return row.id;
  };

  const search = async (jobId: string, as = t.gql) => {
    const res = await as(FIND, { jobId });
    expect(res.errors).toBeUndefined();
    await t.app.get(JobRunnerService).drain();
    const people = await as<People>(PEOPLE, { jobId });
    expect(people.errors).toBeUndefined();
    return people.data!.jobPeople;
  };

  it('finds the contact in the ad, with proof, the printed email and three indicators', async () => {
    const jobId = await job(AD);

    const people = await search(jobId);

    expect(people.search).toEqual({ status: 'DONE', error: null });
    expect(people.contacts).toEqual([
      expect.objectContaining({
        name: 'Anna Schmidt',
        title: 'Senior Recruiterin',
        email: 'anna.schmidt@acme.de',
        roleKind: 'JOB_AD',
        state: 'NEW',
        roleRelevance: 'HIGH',
        evidenceConfidence: 'MEDIUM',
        freshness: 'FRESH',
        otherJobs: 0,
        possiblySame: 0,
        evidence: [
          {
            source: 'JOB_AD',
            url: 'https://acme.de/jobs/1',
            quote:
              'Deine Ansprechpartnerin:\nAnna Schmidt\nSenior Recruiterin\nanna.schmidt@acme.de',
            quoteMatched: true,
          },
        ],
        emailChecks: [{ state: 'PUBLISHED', url: 'https://acme.de/jobs/1' }],
      }),
    ]);
    expect(people.contacts[0]?.keptUntil).not.toBeNull();
  });

  it('makes no copies when the search runs again', async () => {
    const jobId = await job(AD);
    await search(jobId);
    await search(jobId);

    expect(await t.prisma.contact.count()).toBe(1);
    expect(await t.prisma.contactEvidence.count()).toBe(1);
    expect(await t.prisma.contactEmailCheck.count()).toBe(1);
    expect(await t.prisma.contactJob.count()).toBe(1);
  });

  it('merges on the same email, but never on the same name alone', async () => {
    const first = await job(AD, 1, 1);
    const sameEmail = await job(AD, 1, 2);
    const sameName = await job('Kontakt: Anna Schmidt, Talent Acquisition', 1, 3);
    await search(first);
    await search(sameEmail);
    const third = await search(sameName);

    expect(await t.prisma.contact.count()).toBe(2);
    const merged = (await search(sameEmail)).contacts[0];
    expect(merged).toMatchObject({ otherJobs: 1, possiblySame: 1 });
    expect(merged?.evidence).toHaveLength(2);
    expect(third.contacts[0]).toMatchObject({ email: null, otherJobs: 0, possiblySame: 1 });
  });

  it('keeps or hides a person for this job; not relevant goes last', async () => {
    const jobId = await job(
      'Kontakt: Anna Schmidt, Senior Recruiterin\nFragen? Max Weber, Head of Engineering',
    );
    const { contacts } = await search(jobId);
    const anna = contacts.find((c) => c.name === 'Anna Schmidt')!;
    expect(contacts.map((c) => c.name)).toEqual(['Anna Schmidt', 'Max Weber']);

    const res = await t.gql(SET_STATE, {
      input: { contactId: anna.id, jobId, state: 'NOT_RELEVANT' },
    });
    expect(res.errors).toBeUndefined();
    const after = (await t.gql<People>(PEOPLE, { jobId })).data!.jobPeople.contacts;
    expect(after.map((c) => [c.name, c.state])).toEqual([
      ['Max Weber', 'NEW'],
      ['Anna Schmidt', 'NOT_RELEVANT'],
    ]);

    const wrongJob = await t.gql(SET_STATE, {
      input: { contactId: anna.id, jobId: await job(null, 1, 9), state: 'KEPT' },
    });
    expect(codeOf(wrongJob)).toBe('CONTACT_NOT_FOUND');
  });

  it('adds a person you found, kept, with your link as the only proof', async () => {
    const jobId = await job(null);
    const res = await t.gql<{ addContact: Contact }>(ADD, {
      input: {
        jobId,
        name: '  Lena   Weber ',
        title: 'HR Business Partner',
        email: 'Lena.Weber@acme.de',
        url: 'https://acme.de/team',
      },
    });

    expect(res.errors).toBeUndefined();
    expect(res.data?.addContact).toMatchObject({
      name: 'Lena Weber',
      roleKind: 'HR',
      state: 'KEPT',
      evidenceConfidence: 'LOW',
      emailChecks: [{ state: 'USER_ADDED' }],
    });
    expect((await t.prisma.contact.findFirst())?.email).toBe('lena.weber@acme.de');

    const badUrl = await t.gql(ADD, { input: { jobId, name: 'Lena Weber', url: 'javascript:x' } });
    expect(badUrl.errors).toBeDefined();
    const oneName = await t.gql(ADD, { input: { jobId, name: 'Lena', url: 'https://acme.de' } });
    expect(codeOf(oneName)).toBe('CONTACT_NAME_INVALID');
  });

  it('never saves a person who asked not to be contacted', async () => {
    const keyHash = createHash('sha256').update('email:anna.schmidt@acme.de').digest('hex');
    await t.prisma.contactSuppression.create({ data: { userId: 1, keyHash, reason: 'OBJECTED' } });
    const jobId = await job(AD);

    expect((await search(jobId)).contacts).toEqual([]);
    const added = await t.gql(ADD, {
      input: { jobId, name: 'Anna Schmidt', email: 'anna.schmidt@acme.de', url: 'https://x.de' },
    });
    expect(codeOf(added)).toBe('CONTACT_SUPPRESSED');
    expect(await t.prisma.contact.count()).toBe(0);
  });

  it('finishes with nobody when the ad names no one', async () => {
    const people = await search(await job(null));
    expect(people).toEqual({ search: { status: 'DONE', error: null }, contacts: [] });
  });

  it('marks the search failed when People is switched off before it runs', async () => {
    const jobId = await job(AD);
    // A search saved just before an admin switched People off.
    await t.gql(ROLLOUT, { input: { peopleRollout: 'OFF' } });
    await t.prisma.peopleSearch.create({ data: { userId: 1, jobId } });
    await t.app
      .get(OutboxService)
      .enqueue({ kind: PEOPLE_SEARCH_JOB, userId: 1, payload: { jobId } });
    await t.app.get(JobRunnerService).drain();

    const row = await t.prisma.peopleSearch.findFirst();
    expect(row?.status).toBe('FAILED');
    expect(await t.prisma.contact.count()).toBe(0);
  });

  it('is only for users it is switched on for, and each user sees only their own', async () => {
    const adminJob = await job(AD);
    await search(adminJob);

    expect(codeOf(await t.asUser(PEOPLE, { jobId: adminJob }))).toBe('PEOPLE_DISABLED');
    expect(codeOf(await t.asUser(FIND, { jobId: adminJob }))).toBe('PEOPLE_DISABLED');

    await t.gql(ROLLOUT, { input: { peopleRollout: 'EVERYONE' } });
    expect(codeOf(await t.asUser(PEOPLE, { jobId: adminJob }))).toBe('JOB_NOT_FOUND');
    const anna = await t.prisma.contact.findFirstOrThrow();
    const hide = await t.asUser(SET_STATE, {
      input: { contactId: anna.id, jobId: adminJob, state: 'NOT_RELEVANT' },
    });
    expect(codeOf(hide)).toBe('CONTACT_NOT_FOUND');

    // The same job on the user's own list: their search makes their own contact.
    await t.prisma.userJob.create({ data: { userId: 2, jobId: adminJob } });
    const mine = await search(adminJob, t.asUser);
    expect(mine.contacts).toHaveLength(1);
    expect(mine.contacts[0]?.id).not.toBe(anna.id);
    expect(await t.prisma.contact.count({ where: { userId: 2 } })).toBe(1);
  });
});
