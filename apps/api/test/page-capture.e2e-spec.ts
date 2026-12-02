import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { TestApp } from './helpers';
import { createTestApp, resetDatabase, seedTestUsers } from './helpers';

const CAPTURE = `mutation ($input: PageCaptureInput!) {
  addJobFromPage(input: $input) { jobId title company outcome via skipped aiProblem draft { title companyName city } }
}`;

interface Capture {
  addJobFromPage: {
    jobId: string | null;
    title: string;
    company: string;
    outcome: string;
    via: string;
    skipped: boolean;
    aiProblem: string | null;
    draft: { title: string; companyName: string; city: string | null } | null;
  };
}

const posting = (title: string, company: string, description: string) =>
  JSON.stringify({
    '@type': 'JobPosting',
    title,
    hiringOrganization: { name: company },
    jobLocation: { address: { addressLocality: 'Berlin', addressCountry: 'DE' } },
    description,
  });

describe('the "+ Job Hunter" button', () => {
  let t: TestApp;
  let waiting: string;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.app.close();
  });
  beforeEach(async () => {
    await resetDatabase(t.prisma);
    await seedTestUsers(t.prisma);
    await t.prisma.profile.create({ data: { userId: 1, alertJobs: true } });
    const company = await t.prisma.company.create({ data: { name: 'Zalando SE' } });
    const job = await t.prisma.job.create({
      data: {
        externalId: 'mail:linkedin:1',
        source: 'EMAIL_ALERT',
        provider: 'linkedin',
        title: 'Data Engineer',
        companyId: company.id,
        url: 'https://www.linkedin.com/comm/jobs/view/1',
        postedAt: new Date(),
        raw: {
          alert: { board: 'linkedin', url: 'x', subject: 'Data Engineer', truncated: false },
          tries: 2,
        },
        listedFor: { create: { userId: 1 } },
      },
    });
    waiting = job.id;
  });

  const send = (input: Record<string, unknown>, as = t.gql) =>
    as<Capture>(CAPTURE, {
      input: {
        url: 'https://www.linkedin.com/jobs/view/1',
        title: 'Data Engineer | Zalando SE | LinkedIn',
        text: 'Data Engineer\nZalando SE · Berlin\nAbout the job\nYou build our data pipelines.',
        jsonLd: [],
        ...input,
      },
    });

  it("gives a waiting email job its full ad from the page's job info", async () => {
    const res = await send({
      jsonLd: [posting('Data Engineer (m/w/d)', 'Zalando SE', '<p>You build pipelines.</p>')],
    });
    expect(res.errors).toBeUndefined();
    expect(res.data!.addJobFromPage).toEqual({
      jobId: waiting,
      title: 'Data Engineer (m/w/d)',
      company: 'Zalando SE',
      outcome: 'COMPLETED',
      via: 'JOB_INFO',
      skipped: false,
      aiProblem: null,
      draft: null,
    });
    const job = await t.prisma.job.findUniqueOrThrow({ where: { id: waiting } });
    expect(job.description).toBe('You build pipelines.');
    expect(job.city).toBe('Berlin');
  });

  it('uses the page text as the ad after "Get it now", with no AI key', async () => {
    const res = await send({ forJobId: waiting });
    expect(res.data!.addJobFromPage).toMatchObject({ outcome: 'COMPLETED', via: 'TEXT' });
    const job = await t.prisma.job.findUniqueOrThrow({ where: { id: waiting } });
    expect(job.description).toContain('You build our data pipelines.');
  });

  it('adds a page with job info as a new job, once', async () => {
    const input = {
      url: 'https://careers.example.com/42',
      jsonLd: [posting('Analytics Engineer', 'Otto GmbH', 'Ad text')],
    };
    const first = await send(input);
    expect(first.data!.addJobFromPage).toMatchObject({ outcome: 'ADDED', via: 'JOB_INFO' });
    const again = await send(input);
    expect(again.data!.addJobFromPage).toMatchObject({
      outcome: 'ALREADY',
      jobId: first.data!.addJobFromPage.jobId,
    });
  });

  it('reads the page itself, free, and saves it when title and company are found', async () => {
    const res = await send({
      url: 'https://de.indeed.com/viewjob?jk=1',
      title: 'Frontend Developer - Nordlicht Software GmbH - Hamburg | Indeed.com',
      heading: 'Frontend Developer (React)',
      company: 'Nordlicht Software GmbH',
      place: 'Hamburg',
      text: 'Frontend Developer (React)\nHybrid\nYour tasks: build React screens.',
    });
    expect(res.errors).toBeUndefined();
    expect(res.data!.addJobFromPage).toMatchObject({
      outcome: 'ADDED',
      via: 'PAGE',
      title: 'Frontend Developer (React)',
      company: 'Nordlicht Software GmbH',
    });
    const job = await t.prisma.job.findUniqueOrThrow({
      where: { id: res.data!.addJobFromPage.jobId! },
    });
    expect(job.city).toBe('Hamburg');
    expect(job.workplace).toBe('HYBRID');
    expect(job.description).toContain('build React screens');
  });

  it('finds the waiting email job by the page title, even when the reading goes wrong', async () => {
    const res = await send({
      url: 'https://de.indeed.com/viewjob?jk=9',
      title: 'Data Engineer - 10115 Berlin - Indeed.com',
      heading: 'Vollständige Stellenbeschreibung',
      company: '10115 Berlin',
      text: 'Data Engineer\nZalando SE\n10115 Berlin\nVollständige Stellenbeschreibung\nYou build our data pipelines.',
    });
    expect(res.errors).toBeUndefined();
    expect(res.data!.addJobFromPage).toMatchObject({
      jobId: waiting,
      outcome: 'COMPLETED',
      via: 'TEXT',
    });
    expect(await t.prisma.job.count()).toBe(1);
  });

  it('asks you to check when the company is not on the page', async () => {
    const res = await send({ text: 'Some other page', title: 'Other', heading: 'Data Analyst' });
    expect(res.data!.addJobFromPage).toMatchObject({
      jobId: null,
      outcome: 'NEEDS_CHECK',
      via: 'PAGE',
      draft: { title: 'Data Analyst', companyName: '' },
    });
  });

  it("never fills another user's email job", async () => {
    const res = await send(
      {
        forJobId: waiting,
        jsonLd: [posting('Data Engineer', 'Zalando SE', 'Ad')],
      },
      t.asUser,
    );
    expect(res.data!.addJobFromPage.outcome).toBe('ADDED');
    const job = await t.prisma.job.findUniqueOrThrow({ where: { id: waiting } });
    expect(job.description).toBeNull();
  });
});
