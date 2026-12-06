import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { TestApp } from './helpers';
import { createTestApp, resetDatabase, seedTestUsers } from './helpers';

const PEOPLE = `query ($jobId: ID!) { jobPeople(jobId: $jobId) { contacts {
  id name roleDetail teamMatch roleRelevance evidenceConfidence recommended
  reasons { code evidenceId team days } sameNameIds sameNames { id why company }
} } }`;
const DETAIL = `query ($id: Int!) { contactDetail(contactId: $id) {
  id name company evidenceConfidence
  evidence { id source }
  jobs { jobId jobTitle roleDetail roleRelevance teamMatch applicationStatus reasons { code team } }
  sameNames { id why }
} }`;
const ROLLOUT = `mutation { updateAppSettings(input: { peopleRollout: EVERYONE }) { peopleRollout } }`;

type Code = { errors?: { extensions?: Record<string, unknown> }[] };
const codeOf = (res: Code) => res.errors?.[0]?.extensions?.['apiCode'];

interface Contact {
  id: number;
  name: string;
  roleDetail: string;
  teamMatch: string;
  roleRelevance: string;
  evidenceConfidence: string;
  recommended: boolean;
  reasons: { code: string; evidenceId: number | null; team: string | null; days: number | null }[];
  sameNameIds: number[];
  sameNames: { id: number; why: string[]; company: string | null }[];
}

describe('People Intelligence › why each person is suggested (Phase 2.1)', () => {
  let t: TestApp;
  let companyId: number;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.app.close();
  });
  beforeEach(async () => {
    await resetDatabase(t.prisma);
    await seedTestUsers(t.prisma);
    companyId = (await t.prisma.company.create({ data: { name: 'Acme Mobility GmbH' } })).id;
  });

  const job = async (title: string, description: string | null = null, userId = 1) => {
    const row = await t.prisma.job.create({
      data: { source: 'MANUAL', title, description, companyId, postedAt: new Date() },
    });
    await t.prisma.userJob.create({ data: { userId, jobId: row.id } });
    return row.id;
  };

  /** A contact as a search would save it: proof from a page, linked to jobs. */
  const contact = async (opts: {
    name: string;
    title: string | null;
    jobs: { jobId: string; roleKind: 'JOB_AD' | 'HIRING_LEAD' | 'RECRUITER' | 'LEGAL' | 'OTHER' }[];
    proof: { source: 'JOB_AD' | 'TEAM_PAGE' | 'IMPRESSUM'; quote: string; jobId?: string }[];
    userId?: number;
    company?: number;
    email?: string;
  }) => {
    const userId = opts.userId ?? 1;
    const row = await t.prisma.contact.create({
      data: {
        userId,
        companyId: opts.company ?? companyId,
        name: opts.name,
        nameKey: opts.name.toLowerCase(),
        title: opts.title,
        email: opts.email ?? null,
      },
    });
    for (const link of opts.jobs) {
      await t.prisma.contactJob.create({
        data: { contactId: row.id, userId, jobId: link.jobId, roleKind: link.roleKind },
      });
    }
    for (const [i, p] of opts.proof.entries()) {
      await t.prisma.contactEvidence.create({
        data: {
          contactId: row.id,
          source: p.source,
          url: `https://acme.example/${p.source.toLowerCase()}`,
          quote: p.quote,
          quoteHash: `h${row.id}-${i}`,
          jobId: p.jobId ?? null,
        },
      });
    }
    return row.id;
  };

  const people = async (jobId: string) => {
    const res = await t.gql<{ jobPeople: { contacts: Contact[] } }>(PEOPLE, { jobId });
    expect(res.errors).toBeUndefined();
    return res.data!.jobPeople.contacts;
  };

  it('explains each person, recommends at most two and keeps legal people last', async () => {
    const jobId = await job(
      'Senior Frontend Engineer (m/w/d)',
      'Deine Aufgaben\nIn dieser Rolle berichtest du an\nJana Weber, Engineering Manager Web',
    );
    const jana = await contact({
      name: 'Jana Weber',
      title: 'Engineering Manager Web',
      jobs: [{ jobId, roleKind: 'JOB_AD' }],
      proof: [
        { source: 'JOB_AD', quote: 'Kontakt: Jana Weber', jobId },
        { source: 'TEAM_PAGE', quote: 'Jana Weber – Engineering Manager Web' },
      ],
    });
    const lead = await contact({
      name: 'Max Lang',
      title: 'Head of Frontend',
      jobs: [{ jobId, roleKind: 'HIRING_LEAD' }],
      proof: [{ source: 'TEAM_PAGE', quote: 'Max Lang – Head of Frontend' }],
    });
    const lead2 = await contact({
      name: 'Ute Berg',
      title: 'Team Lead',
      jobs: [{ jobId, roleKind: 'HIRING_LEAD' }],
      proof: [{ source: 'TEAM_PAGE', quote: 'Ute Berg – Team Lead' }],
    });
    const boss = await contact({
      name: 'Sabine Hoffmann',
      title: 'Geschäftsführerin',
      jobs: [{ jobId, roleKind: 'LEGAL' }],
      proof: [{ source: 'IMPRESSUM', quote: 'Geschäftsführerin: Sabine Hoffmann' }],
    });

    const list = await people(jobId);
    expect(list.map((c) => c.id)).toEqual([jana, lead, lead2, boss]);
    const [first, second, third, last] = list;
    expect(first).toMatchObject({
      roleDetail: 'HIRING_MANAGER',
      teamMatch: 'SAME',
      roleRelevance: 'HIGH',
      evidenceConfidence: 'HIGH',
      recommended: true,
    });
    expect(first?.reasons[0]?.code).toBe('AD_HIRING_MANAGER');
    expect(second).toMatchObject({ roleDetail: 'HEAD_OF_TEAM', recommended: true });
    expect(second?.reasons[0]).toMatchObject({ code: 'TEAM_LEADER', team: 'FRONTEND' });
    // A third high one is not recommended: at most two per job.
    expect(third).toMatchObject({ roleRelevance: 'HIGH', recommended: false });
    expect(last).toMatchObject({ roleDetail: 'LEGAL_REP', roleRelevance: 'LOW' });
    expect(last?.reasons[0]?.code).toBe('GENERAL');
  });

  it('gives the same person a different relevance on each job, from shared proof', async () => {
    const web = await job('Senior Frontend Engineer');
    const data = await job('Data Engineer (Platform)');
    const jana = await contact({
      name: 'Jana Weber',
      title: 'Engineering Manager Web',
      jobs: [
        { jobId: web, roleKind: 'HIRING_LEAD' },
        { jobId: data, roleKind: 'HIRING_LEAD' },
      ],
      proof: [{ source: 'TEAM_PAGE', quote: 'Jana Weber – Engineering Manager Web' }],
    });
    await t.prisma.application.create({ data: { userId: 1, jobId: web, status: 'APPLIED' } });

    expect((await people(web))[0]?.roleRelevance).toBe('HIGH');
    expect((await people(data))[0]?.roleRelevance).toBe('LOW');

    const res = await t.gql<{
      contactDetail: {
        company: string;
        evidence: unknown[];
        jobs: { jobId: string; roleRelevance: string; applicationStatus: string | null }[];
      };
    }>(DETAIL, { id: jana });
    expect(res.errors).toBeUndefined();
    const detail = res.data!.contactDetail;
    expect(detail.company).toBe('Acme Mobility GmbH');
    expect(detail.evidence).toHaveLength(1);
    const byJob = Object.fromEntries(detail.jobs.map((j) => [j.jobId, j]));
    expect(byJob[web]).toMatchObject({ roleRelevance: 'HIGH', applicationStatus: 'APPLIED' });
    expect(byJob[data]).toMatchObject({ roleRelevance: 'LOW', applicationStatus: null });
  });

  it('shows same-name people only when they share something, and never merges them', async () => {
    const jobId = await job('Senior Frontend Engineer');
    const other = (await t.prisma.company.create({ data: { name: 'Other AG' } })).id;
    const a = await contact({
      name: 'Thomas Müller',
      title: 'Head of Frontend',
      jobs: [{ jobId, roleKind: 'HIRING_LEAD' }],
      proof: [{ source: 'TEAM_PAGE', quote: 'Thomas Müller – Head of Frontend' }],
    });
    const b = await contact({
      name: 'Thomas Müller',
      title: 'Team Lead',
      jobs: [{ jobId, roleKind: 'HIRING_LEAD' }],
      proof: [{ source: 'TEAM_PAGE', quote: 'Thomas Müller – Team Lead' }],
    });
    // Same name at another company, nothing else in common: just someone else.
    const c = await contact({
      name: 'Thomas Müller',
      title: 'Controller',
      jobs: [{ jobId, roleKind: 'OTHER' }],
      proof: [{ source: 'TEAM_PAGE', quote: 'Thomas Müller – Controller' }],
      company: other,
    });

    const list = await people(jobId);
    const byId = Object.fromEntries(list.map((x) => [x.id, x]));
    expect(byId[a]?.sameNames).toEqual([
      { id: b, why: ['SAME_COMPANY'], company: 'Acme Mobility GmbH' },
    ]);
    expect(byId[a]?.sameNameIds).toEqual([b]);
    expect(byId[c]?.sameNameIds).toEqual([]);
    expect(await t.prisma.contact.count()).toBe(3);
  });

  it("never shows another user's contact, and needs People switched on", async () => {
    const mine = await job('Frontend Developer');
    const theirs = await job('Frontend Developer', null, 2);
    const id = await contact({
      name: 'Anna Roth',
      title: 'Recruiter',
      jobs: [{ jobId: theirs, roleKind: 'RECRUITER' }],
      proof: [{ source: 'TEAM_PAGE', quote: 'Anna Roth – Recruiter' }],
      userId: 2,
    });
    // The admin (user 1) asks for user 2's contact: not found, like a wrong id.
    expect(codeOf(await t.gql(DETAIL, { id }))).toBe('CONTACT_NOT_FOUND');
    expect(await people(mine)).toEqual([]);

    // User 2 is not an admin: People is off for them until the rollout includes everyone.
    expect(codeOf(await t.asUser(DETAIL, { id }))).toBe('PEOPLE_DISABLED');
    expect((await t.gql(ROLLOUT)).errors).toBeUndefined();
    const res = await t.asUser<{ contactDetail: { jobs: { jobId: string }[] } }>(DETAIL, { id });
    expect(res.errors).toBeUndefined();
    expect(res.data?.contactDetail.jobs.map((j) => j.jobId)).toEqual([theirs]);
  });
});
