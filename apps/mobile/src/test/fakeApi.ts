import type { AppNotification, Job, Profile } from '@jobsearch/data';

/** What a fake operation answers: GraphQL's { data } or { errors }. */
type Answer = { data: unknown } | { errors: { message: string; extensions?: object }[] };
export type Handler = (variables: Record<string, unknown>) => Answer;

export interface Call {
  operation: string;
  variables: Record<string, unknown>;
}

/**
 * Answers the app's GraphQL requests by operation name (Me, LogIn, JobsPage…), like the web
 * tests' MSW server. Returns the list of requests made, to check what the app sent.
 */
const DEFAULTS: Record<string, Handler> = {
  Stories: () => ({ data: { stories: [] } }),
  StoryDrafts: () => ({ data: { storyDrafts: [] } }),
  MessageTemplates: () => ({ data: { messageTemplates: [] } }),
};

export function fakeApi(handlers: Record<string, Handler>): Call[] {
  const calls: Call[] = [];
  jest.spyOn(globalThis, 'fetch').mockImplementation((url, init) => {
    // A file (a PDF) is a plain GET with no body: answer a few bytes, and note it as "GET".
    if (init?.body === undefined) {
      calls.push({ operation: 'GET', variables: { url } });
      return Promise.resolve(new Response(new Uint8Array([37, 80, 68, 70]), { status: 200 }));
    }
    const body = JSON.parse(init.body as string) as {
      query: string;
      variables?: Record<string, unknown>;
    };
    const operation = /(?:query|mutation)\s+(\w+)/.exec(body.query)?.[1] ?? '';
    const variables = body.variables ?? {};
    calls.push({ operation, variables });
    // Set-up progress asks for these on many screens: empty unless a test says otherwise.
    const handler = handlers[operation] ?? DEFAULTS[operation];
    const answer = handler
      ? handler(variables)
      : { errors: [{ message: `No fake for ${operation}` }] };
    return Promise.resolve(
      new Response(JSON.stringify(answer), { headers: { 'Content-Type': 'application/json' } }),
    );
  });
  return calls;
}

export const user = {
  id: 1,
  email: 'ada@example.com',
  name: 'Ada',
  role: 'USER',
  locale: 'en',
  aiProvider: 'CLAUDE',
  aiBackup: null,
  onboarded: true,
};

/** A finished log-in step (logIn, signUp and the code screens answer one). */
export function done(who: object = user) {
  return { next: 'DONE', user: who, ticket: null, sentTo: null, resendIn: null };
}

/** A job with only what the list shows; the rest is filled with empty values. */
export function job(over: Partial<Job> & Pick<Job, 'id' | 'title'>): Job {
  return {
    source: 'MANUAL',
    company: { id: 1, name: 'Acme', logoUrl: null },
    url: null,
    postedAt: '2026-11-01T10:00:00.000Z',
    seniority: null,
    jobFunction: null,
    skills: [],
    city: null,
    countryCode: null,
    language: null,
    salaryMinUsd: null,
    salaryMaxUsd: null,
    salaryEstimated: false,
    provider: null,
    alsoOn: [],
    workplace: null,
    visa: null,
    industry: null,
    description: null,
    postingStatus: 'active',
    checkedAt: null,
    lastCheck: null,
    checkReason: null,
    applicationStatus: 'NONE',
    matchStatus: null,
    matchScore: null,
    fitScore: null,
    fitEstimate: false,
    applyScore: null,
    createdAt: '2026-11-01T10:00:00.000Z',
    ...over,
  };
}

/** A 🔔 notification: by default, unread new jobs from the search "Data jobs". */
export function notification(over: Partial<AppNotification> & Pick<AppNotification, 'id'>) {
  return {
    kind: 'NEW_MATCHES',
    searchName: 'Data jobs',
    count: 1,
    fitMin: 60,
    jobs: [{ id: '5', title: 'Data Engineer', company: 'HelloFresh', fit: 82 }],
    at: null,
    refId: null,
    hidden: 0,
    kept: 0,
    mails: 0,
    undone: false,
    failed: 0,
    belowTarget: 0,
    target: null,
    usedMaster: 0,
    costCents: null,
    savedPercent: 0,
    backupUsed: 0,
    backupReason: null,
    mainAi: null,
    backupAi: null,
    currency: null,
    reason: null,
    briefing: null,
    weekly: null,
    alerts: null,
    readAt: null,
    createdAt: '2026-11-09T08:00:00.000Z',
    ...over,
  } satisfies AppNotification;
}

/** A saved profile with a resume; the rest is empty. */
export function profile(over: Partial<Profile> = {}): Profile {
  return {
    firstName: 'Ada',
    lastName: 'Lovelace',
    gender: '',
    dateOfBirth: '',
    nationality: '',
    headline: 'Data engineer',
    targetRoles: ['Data Engineer'],
    locations: ['Berlin'],
    skills: ['SQL', 'Python'],
    keywords: [],
    languages: ['German A2'],
    yearsExperience: null,
    linkedinUrl: null,
    githubUrl: null,
    websiteUrl: null,
    resumeText: 'resume text',
    resumeFileName: 'cv.pdf',
    resumeLanguage: 'en',
    otherResumes: [],
    phone: '',
    address: '',
    workPermit: '',
    noticePeriod: '',
    salaryExpectation: '',
    relocation: '',
    employmentType: '',
    workplacePreference: '',
    drivingLicence: '',
    applicationNotes: '',
    achievements: '',
    resumeMaxPages: 2,
    keepMySections: false,
    notifyNewMatches: true,
    fillSavedAnswers: true,
    showStretches: false,
    matchFitMin: 70,
    briefingOn: false,
    briefingAt: '08:00',
    weeklyReport: true,
    mailAutoStatus: false,
    autoNoReply: true,
    resumeSuggestions: [],
    resumeReviewPrompt: '',
    customFields: [],
    updatedAt: '2026-12-01T08:00:00.000Z',
    ...over,
  };
}
