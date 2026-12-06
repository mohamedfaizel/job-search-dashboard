import { describe, expect, it } from 'vitest';
import type { ContactInsightInput } from './contact-intelligence';
import {
  contactFamilies,
  contactInsight,
  familiesOf,
  jobFamilies,
  namedAsManager,
  recommendedIds,
  relevanceFor,
  roleDetail,
  sameNameWhy,
  teamMatch,
} from './contact-intelligence';

const NOW = new Date('2026-12-06T12:00:00Z');
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000);

function input(over: Partial<ContactInsightInput> = {}): ContactInsightInput {
  return {
    name: 'Jana Weber',
    title: null,
    roleKind: 'OTHER',
    evidence: [],
    lastActivityAt: daysAgo(1),
    job: {
      id: 'job-1',
      title: 'Senior Frontend Engineer (m/w/d)',
      skills: ['React', 'TypeScript'],
      description: null,
    },
    ...over,
  };
}

const adProof = (quote: string, readAt = daysAgo(3)) => ({
  id: 11,
  source: 'JOB_AD' as const,
  url: 'https://acme.example/jobs/1',
  quote,
  quoteMatched: true,
  jobId: 'job-1',
  readAt,
});
const teamProof = (readAt = daysAgo(3)) => ({
  id: 12,
  source: 'TEAM_PAGE' as const,
  url: 'https://acme.example/team',
  quote: 'Jana Weber – Engineering Manager Web',
  quoteMatched: true,
  jobId: null,
  readAt,
});

describe('roleDetail', () => {
  it.each([
    ['Engineering Manager Web', 'HIRING_LEAD', 'ENGINEERING_MANAGER'],
    ['Teamleiterin Softwareentwicklung', 'HIRING_LEAD', 'ENGINEERING_MANAGER'],
    ['Head of Engineering', 'HIRING_LEAD', 'HEAD_OF_ENGINEERING'],
    ['Leiter Softwareentwicklung', 'HIRING_LEAD', 'HEAD_OF_ENGINEERING'],
    ['VP Engineering', 'HIRING_LEAD', 'HEAD_OF_ENGINEERING'],
    ['Head of Frontend', 'HIRING_LEAD', 'HEAD_OF_TEAM'],
    ['CTO', 'HIRING_LEAD', 'CTO'],
    ['Technischer Geschäftsführer', 'OTHER', 'CTO'],
    ['Tech Lead Backend', 'HIRING_LEAD', 'TEAM_LEAD'],
    ['Technical Recruiter', 'RECRUITER', 'TECH_RECRUITER'],
    ['IT-Recruiterin', 'RECRUITER', 'TECH_RECRUITER'],
    ['Talent Acquisition Partner', 'RECRUITER', 'TALENT_ACQUISITION'],
    ['Senior Recruiterin', 'RECRUITER', 'RECRUITER'],
    ['Head of HR', 'HR', 'HR_GENERAL'],
    ['Personalreferentin', 'HR', 'HR_GENERAL'],
    ['Geschäftsführerin', 'OTHER', 'OTHER'],
    ['Founder & CEO', 'OTHER', 'OTHER'],
    ['Software Engineer', 'OTHER', 'OTHER'],
    ['Account Manager', 'OTHER', 'OTHER'],
  ] as const)('%s → %s', (title, kind, expected) => {
    expect(roleDetail(kind, title, false)).toBe(expected);
  });

  it('keeps Impressum representatives as legal, whatever their title', () => {
    expect(roleDetail('LEGAL', 'Geschäftsführer', false)).toBe('LEGAL_REP');
    expect(roleDetail('LEGAL', 'CTO', false)).toBe('LEGAL_REP');
  });

  it('says hiring manager only when the ad says so', () => {
    expect(roleDetail('JOB_AD', 'Recruiterin', true)).toBe('HIRING_MANAGER');
    expect(roleDetail('JOB_AD', null, false)).toBe('OTHER');
  });
});

describe('namedAsManager', () => {
  it('finds manager words in the quote, in English and German', () => {
    expect(namedAsManager('Jana Weber', ['You will report to Jana Weber'], null)).toBe(true);
    expect(namedAsManager('Jana Weber', ['Ihre zukünftige Führungskraft: Jana Weber'], null)).toBe(
      true,
    );
    expect(namedAsManager('Jana Weber', ['Sie berichten direkt an Jana Weber'], null)).toBe(true);
    expect(namedAsManager('Jana Weber', ['Hiring Manager: Jana Weber'], null)).toBe(true);
  });

  it('does not treat a plain contact or recruiter line as a manager', () => {
    expect(namedAsManager('Anna Roth', ['Ihre Ansprechpartnerin: Anna Roth'], null)).toBe(false);
    expect(namedAsManager('Anna Roth', ['Questions? Contact Anna Roth, Recruiter'], null)).toBe(
      false,
    );
    expect(namedAsManager('Anna Roth', ['Fachliche Ansprechpartnerin: Anna Roth'], null)).toBe(
      false,
    );
  });

  it('reads the ad line with the name and the line before it', () => {
    const ad = 'Über uns\nIn dieser Rolle berichtest du an\nDr. Jana Weber (Head of Web)\nBenefits';
    expect(namedAsManager('Dr. Jana Weber', ['Kontakt: Jana Weber'], ad)).toBe(true);
    expect(namedAsManager('Tobias Kern', ['Kontakt: Tobias Kern'], ad)).toBe(false);
  });
});

describe('teamMatch', () => {
  const job = jobFamilies('Senior Frontend Engineer (m/w/d)', []);

  it('finds the same team', () => {
    expect(teamMatch(contactFamilies('Engineering Manager Web', 'ENGINEERING_MANAGER'), job)).toBe(
      'SAME',
    );
    expect(teamMatch(contactFamilies('Head of Frontend', 'HEAD_OF_TEAM'), job)).toBe('SAME');
  });

  it('finds a close team and another team', () => {
    expect(teamMatch(contactFamilies('Head of Full-Stack', 'HEAD_OF_TEAM'), job)).toBe('RELATED');
    expect(teamMatch(contactFamilies('Head of Data', 'HEAD_OF_TEAM'), job)).toBe('OTHER');
    expect(teamMatch(contactFamilies('Head of Finance', 'HEAD_OF_TEAM'), job)).toBe('OTHER');
  });

  it('lets an engineering leader cover every tech team, but not finance', () => {
    const head = contactFamilies('Head of Engineering', 'HEAD_OF_ENGINEERING');
    expect(teamMatch(head, job)).toBe('SAME');
    expect(teamMatch(head, jobFamilies('Data Engineer', []))).toBe('SAME');
    expect(teamMatch(head, jobFamilies('Financial Controller', []))).toBe('OTHER');
  });

  it('does not mix an engineering manager of one team with another team', () => {
    const web = contactFamilies('Engineering Manager Web', 'ENGINEERING_MANAGER');
    expect(teamMatch(web, jobFamilies('Data Engineer (Platform)', []))).toBe('OTHER');
  });

  it('is unknown when a title names no team, which never counts against them', () => {
    expect(teamMatch(contactFamilies('Team Lead', 'TEAM_LEAD'), job)).toBe('UNKNOWN');
    expect(teamMatch(contactFamilies('Head of Web', 'HEAD_OF_TEAM'), new Set())).toBe('UNKNOWN');
  });

  it('falls back to the skills when the job title names no team', () => {
    expect([...jobFamilies('Werkstudent (m/w/d)', ['React', 'CSS'])]).toEqual(['FRONTEND']);
    expect(familiesOf('React Native Developer').has('MOBILE')).toBe(true);
    expect(familiesOf('React Native Developer').has('FRONTEND')).toBe(false);
  });
});

describe('relevanceFor', () => {
  it('follows the rule table', () => {
    expect(relevanceFor('HIRING_MANAGER', 'JOB_AD', 'UNKNOWN')).toBe('HIGH');
    expect(relevanceFor('HR_GENERAL', 'JOB_AD', 'UNKNOWN')).toBe('HIGH');
    expect(relevanceFor('ENGINEERING_MANAGER', 'HIRING_LEAD', 'SAME')).toBe('HIGH');
    expect(relevanceFor('TEAM_LEAD', 'HIRING_LEAD', 'UNKNOWN')).toBe('HIGH');
    expect(relevanceFor('HEAD_OF_TEAM', 'HIRING_LEAD', 'RELATED')).toBe('MEDIUM');
    expect(relevanceFor('HEAD_OF_TEAM', 'HIRING_LEAD', 'OTHER')).toBe('LOW');
    expect(relevanceFor('CTO', 'HIRING_LEAD', 'SAME')).toBe('MEDIUM');
    expect(relevanceFor('TECH_RECRUITER', 'RECRUITER', 'UNKNOWN')).toBe('MEDIUM');
    expect(relevanceFor('HR_GENERAL', 'HR', 'UNKNOWN')).toBe('MEDIUM');
    expect(relevanceFor('OTHER', 'OTHER', 'SAME')).toBe('LOW');
  });

  it('never ranks an Impressum representative high', () => {
    for (const team of ['SAME', 'RELATED', 'OTHER', 'UNKNOWN'] as const) {
      expect(relevanceFor('LEGAL_REP', 'LEGAL', team)).toBe('LOW');
    }
  });
});

describe('contactInsight', () => {
  it('names the job-ad manager, linked to the ad proof', () => {
    const got = contactInsight(
      input({
        roleKind: 'JOB_AD',
        title: 'Engineering Manager Web',
        evidence: [adProof('Sie berichten an Jana Weber, Engineering Manager Web'), teamProof()],
      }),
      NOW,
    );
    expect(got.roleDetail).toBe('HIRING_MANAGER');
    expect(got.roleRelevance).toBe('HIGH');
    expect(got.evidenceConfidence).toBe('HIGH');
    expect(got.freshness).toBe('FRESH');
    expect(got.reasons).toEqual([
      { code: 'AD_HIRING_MANAGER', evidenceId: 11, team: null, days: null },
    ]);
  });

  it('does not call an ad contact the manager when the ad does not say so', () => {
    const got = contactInsight(
      input({ roleKind: 'JOB_AD', evidence: [adProof('Ihre Ansprechpartnerin: Jana Weber')] }),
      NOW,
    );
    expect(got.reasons[0]?.code).toBe('AD_CONTACT');
  });

  it('ignores manager words in an ad quote that was not found again', () => {
    const proof = { ...adProof('You will report to Jana Weber'), quoteMatched: false };
    const got = contactInsight(input({ roleKind: 'JOB_AD', evidence: [proof] }), NOW);
    expect(got.roleDetail).not.toBe('HIRING_MANAGER');
    expect(got.reasons.map((r) => r.code)).toEqual(['AD_CONTACT', 'UNCHECKED']);
  });

  it('gives a team leader the team in the reason', () => {
    const got = contactInsight(
      input({ roleKind: 'HIRING_LEAD', title: 'Head of Frontend', evidence: [teamProof()] }),
      NOW,
    );
    expect(got.reasons[0]).toEqual({
      code: 'TEAM_LEADER',
      evidenceId: 12,
      team: 'FRONTEND',
      days: null,
    });
  });

  it('warns about old and unchecked proof without hiding the person', () => {
    const got = contactInsight(
      input({
        roleKind: 'HIRING_LEAD',
        title: 'CTO',
        evidence: [{ ...teamProof(daysAgo(140)), source: 'USER_ADDED', quoteMatched: false }],
      }),
      NOW,
    );
    expect(got.reasons.map((r) => r.code)).toEqual(['SENIOR_TECH', 'OLD_EVIDENCE', 'UNCHECKED']);
    expect(got.reasons[1]?.days).toBe(140);
    expect(got.freshness).toBe('OLD');
  });

  it('gives the same person different relevance on different jobs', () => {
    const base = { roleKind: 'HIRING_LEAD' as const, title: 'Engineering Manager Web' };
    const frontend = contactInsight(input({ ...base, evidence: [teamProof()] }), NOW);
    const data = contactInsight(
      input({
        ...base,
        evidence: [teamProof()],
        job: { id: 'job-2', title: 'Data Engineer', skills: [], description: null },
      }),
      NOW,
    );
    expect(frontend.roleRelevance).toBe('HIGH');
    expect(data.roleRelevance).toBe('LOW');
    expect(data.reasons[0]?.code).toBe('LEADER_OTHER_TEAM');
  });

  it('calls Impressum people a general contact', () => {
    const got = contactInsight(
      input({ roleKind: 'LEGAL', title: 'Geschäftsführerin', evidence: [teamProof()] }),
      NOW,
    );
    expect(got.roleRelevance).toBe('LOW');
    expect(got.reasons[0]?.code).toBe('GENERAL');
  });

  it('keeps the three indicators separate values', () => {
    const got = contactInsight(input({ roleKind: 'RECRUITER', title: 'Recruiter' }), NOW);
    expect(Object.keys(got)).not.toContain('score');
    expect(got.roleRelevance).toBe('MEDIUM');
    expect(got.evidenceConfidence).toBe('LOW');
  });

  it('uses your correction of their role for this job, and says so first (S8)', () => {
    const proof = teamProof();
    const lead = input({
      roleKind: 'HIRING_LEAD',
      title: 'Engineering Manager Web',
      evidence: [proof],
    });
    expect(contactInsight(lead, NOW).roleRelevance).toBe('HIGH');
    const recruiter = contactInsight({ ...lead, roleKindByUser: 'RECRUITER' }, NOW);
    expect(recruiter.roleDetail).toBe('RECRUITER');
    expect(recruiter.reasons.map((r) => r.code)).toEqual(['YOU_SAID', 'RECRUITER']);
    const otherTeam = contactInsight({ ...lead, roleKindByUser: 'OTHER' }, NOW);
    expect(otherTeam.roleRelevance).toBe('LOW');
  });
});

describe('recommendedIds', () => {
  const row = (id: number, roleRelevance: 'HIGH' | 'MEDIUM', evidenceConfidence = 'MEDIUM') => ({
    id,
    state: 'NEW',
    roleRelevance,
    evidenceConfidence: evidenceConfidence as 'HIGH' | 'MEDIUM' | 'LOW',
  });

  it('marks at most two, high relevance with checked proof only', () => {
    const got = recommendedIds([
      row(1, 'HIGH', 'LOW'),
      row(2, 'HIGH'),
      row(3, 'HIGH', 'HIGH'),
      row(4, 'HIGH'),
      row(5, 'MEDIUM', 'HIGH'),
    ]);
    expect([...got]).toEqual([2, 3]);
  });

  it('skips people marked not relevant', () => {
    expect([...recommendedIds([{ ...row(1, 'HIGH'), state: 'NOT_RELEVANT' }])]).toEqual([]);
  });
});

describe('sameNameWhy', () => {
  it('lists what two same-name contacts share', () => {
    expect(
      sameNameWhy(
        { companyId: 1, email: 'j.weber@acme.example', title: 'Head of Web' },
        { companyId: 1, email: 'jana@acme.example', title: 'Head of Web' },
      ),
    ).toEqual(['SAME_COMPANY', 'SAME_EMAIL_DOMAIN', 'SAME_TITLE']);
  });

  it('gives nothing when only the name is the same', () => {
    expect(
      sameNameWhy(
        { companyId: 1, email: null, title: 'Recruiter' },
        { companyId: 2, email: null, title: 'CTO' },
      ),
    ).toEqual([]);
  });
});
