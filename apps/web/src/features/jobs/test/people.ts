import type { JobContact, JobPeople } from '@jobsearch/data';

/** Test data for the People tab: one person with one proof, and the tab around them. */
export const NOW = '2026-12-01T10:00:00.000Z';

export function contact(overrides: Partial<JobContact> = {}): JobContact {
  return {
    id: 1,
    name: 'Anna Schmidt',
    title: 'Head of Engineering',
    email: 'anna@acme.example',
    roleKind: 'HIRING_LEAD',
    state: 'NEW',
    roleRelevance: 'HIGH',
    evidenceConfidence: 'MEDIUM',
    freshness: 'FRESH',
    freshnessDays: 1,
    evidence: [
      {
        id: 11,
        source: 'TEAM_PAGE',
        url: 'https://acme.example/team',
        quote: 'Anna Schmidt – Head of Engineering',
        quoteMatched: true,
        byAi: false,
        readAt: NOW,
      },
    ],
    emailChecks: [{ state: 'PUBLISHED', url: 'https://acme.example/team', checkedAt: NOW }],
    otherJobs: 0,
    possiblySame: 0,
    sameNameIds: [],
    keptUntil: '2027-03-01T10:00:00.000Z',
    sentAt: null,
    roleKindByUser: null,
    roleDetail: 'HEAD_OF_ENGINEERING',
    teamMatch: 'UNKNOWN',
    reasons: [{ code: 'SENIOR_TECH', evidenceId: 11, team: null, days: null }],
    recommended: false,
    threads: [],
    wroteRecently: null,
    ...overrides,
  };
}

export function tab(overrides: Partial<JobPeople> = {}): JobPeople {
  return {
    jobId: 'job-1',
    website: 'https://acme.example',
    websiteIsYours: false,
    companyName: 'Acme GmbH',
    websiteFound: false,
    search: { status: 'DONE', error: null, finishedAt: NOW, pages: [] },
    contacts: [],
    ...overrides,
  };
}
