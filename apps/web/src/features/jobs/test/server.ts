import type {
  Funnel,
  JobTrust,
  KitRun,
  OfferNote,
  SalaryResearch,
  Application,
  ApplicationStatus,
  ApplyQueueItem,
  InterviewPrep,
  JobInsights,
  JobMatch,
  JobResume,
  MailSuggestion,
  Profile,
  RemovedTerm,
  Rewrite,
  SavedAnswer,
  TailoredResume,
  SavedSearch,
} from '@jobsearch/data';
import { API_URL, jobResumeUrl } from '@jobsearch/data';
import { http, HttpResponse } from 'msw';
import { graphql } from 'msw/graphql';
import { setupServer } from 'msw/node';
import { FILTER_OPTIONS, JOBS } from './fixtures';

/** Handlers for our GraphQL endpoint (MSW 3 scopes GraphQL handlers to a URL). */
export const api = graphql.link(API_URL);

/** Every request the dashboard made in the current test, so tests can check the variables. */
/** Files the app started downloading (see setup.ts). */
export const downloads: string[] = [];

export const requests: { operation: string; variables: Record<string, unknown> }[] = [];

/** Ids of the jobs the test user has hidden, so hiding works like the real API. */
export const hiddenIds = new Set<string>();
/** Ids of the jobs the test user deleted. */
export const deletedIds = new Set<string>();

/** Profile › Jobs I never want, as the test user saved it. */
export const skipRules: { words: string[]; skipGerman: boolean } = { words: [], skipGerman: true };

/** Jobs from alert emails that your rules skipped, in the current test. */
export const alertSkipped = { count: 0 };
/** Link-only alert jobs that need Claude in Chrome, in the current test. */
export const chromeJobs: {
  ref: string;
  jobId: string;
  url: string;
  title: string;
  company: string;
}[] = [];

/** Companies from 3+ alerts whose career page could be watched. Tests fill it. */
export const watchSuggestions: {
  companyId: number;
  company: string;
  board: string;
  jobs: number;
}[] = [];

/** The test user's tracker. Tests fill it; status changes update it like the real API. */
export const applications: Application[] = [];

/** What "Is this job real?" answers, by job id; jobs not listed show no warning signs. */
export const trust = new Map<string, JobTrust>();
const NO_SIGNS: JobTrust = { level: 'OK', flags: [], reposts: 0, firstPostedAt: null, ageDays: 1 };

/** What the Salary tab gets; null = no similar jobs with a salary. */
export const salary: { current: SalaryResearch | null } = { current: null };
/** The offer helper's notes for the job at Offer; null while they are being written. */
export const offerNote: { current: OfferNote | null } = { current: null };
const NO_SALARIES: SalaryResearch = {
  currency: 'USD',
  basis: 'NONE',
  sampleSize: 0,
  estimatedCount: 0,
  low: null,
  median: null,
  high: null,
  jobMin: null,
  jobMax: null,
  ask: null,
  examples: [],
  expectation: '',
  prompt: 'Please help me negotiate my salary for this job.',
};

/** The funnel the API answers; null = made from `applications` (each counts for its status). */
export const funnel: { current: Funnel | null } = { current: null };

const funnelFrom = (apps: Application[]): Funnel => {
  const count = (...statuses: Application['status'][]) =>
    apps.filter((a) => statuses.includes(a.status)).length;
  const applied = count('APPLIED', 'INTERVIEWING', 'OFFER', 'REJECTED');
  return {
    tracked: apps.length,
    applied,
    interviews: count('INTERVIEWING', 'OFFER'),
    offers: count('OFFER'),
    rejected: count('REJECTED'),
    waiting: count('APPLIED'),
    responseRate: applied ? (applied - count('APPLIED')) / applied : null,
    interviewRate: applied ? count('INTERVIEWING', 'OFFER') / applied : null,
    offerRate: null,
    medianDaysToReply: null,
    appliedLast7Days: applied,
    appliedLast30Days: applied,
    bySource: [],
  };
};

/** Employer-email suggestions waiting for an answer in the current test. */
export const mailSuggestions: MailSuggestion[] = [];

/** Gmail as Settings set it up: off unless a test connects an account. */
export const gmailAccounts: { configured: boolean; count: number; found: number } = {
  configured: false,
  count: 0,
  found: 0,
};

/** The test user's saved searches, shown in the Quick panel's third tab. */
export const savedSearches: SavedSearch[] = [];

/** The job's "Rewrite my resume" changes; null until rewritten. Tests set `next` for the AI reply. */
export const rewrite: { current: Rewrite | null; next: Rewrite | null; error: string | null } = {
  current: null,
  next: null,
  error: null,
};

/** A rewrite with one kept change, one undone and one blocked, scored 71% → 89%. */
export const REWRITE: Rewrite = {
  changes: [
    {
      line: 4,
      action: 'REWORD',
      old: '- Wrote unit tests for the app.',
      text: '- Wrote unit tests with Jest for the GraphQL checkout flow.',
      before: null,
      why: 'Jest is on My skills',
      keep: true,
      blocked: null,
      mine: false,
    },
    {
      line: 6,
      action: 'MOVE',
      old: '- Cut page load time by 40%.',
      text: '',
      before: 3,
      why: 'most relevant first',
      keep: true,
      blocked: null,
      mine: false,
    },
    {
      line: 8,
      action: 'CUT',
      old: '- Maintained the admin tool.',
      text: '',
      before: null,
      why: 'not relevant',
      keep: false,
      blocked: null,
      mine: false,
    },
    {
      line: 10,
      action: 'REWORD',
      old: 'React, TypeScript',
      text: 'React, TypeScript, Kubernetes',
      before: null,
      why: 'the ad asks for it',
      keep: false,
      blocked: '"Kubernetes" is not in your resume or My skills',
      mine: false,
    },
  ],
  scoreBefore: 71,
  scoreAfter: 89,
  unchanged: 12,
  text: 'Rewritten resume',
  preview: [
    { line: 1, text: '# Jane Doe', changed: false, mine: false },
    { line: 2, text: '## Experience', changed: false, mine: false },
    { line: 3, text: '### Developer | Acme | 2020 - 2024', changed: false, mine: false },
    { line: 6, text: '- Cut page load time by 40%.', changed: true, mine: false },
    {
      line: 4,
      text: '- Wrote unit tests with Jest for the GraphQL checkout flow.',
      changed: true,
      mine: false,
    },
    { line: 5, text: '', changed: false, mine: false },
    { line: 8, text: '- Maintained the admin tool.', changed: false, mine: false },
    { line: 9, text: '## Skills', changed: false, mine: false },
    { line: 10, text: 'React, TypeScript', changed: false, mine: false },
  ],
};

/** The test user's Apply queue. Marking a job Applied takes it out, like the real API. */
export const applyQueue: ApplyQueueItem[] = [];

function queueItem(jobId: string): ApplyQueueItem | null {
  const job = JOBS.find((j) => j.id === jobId);
  if (!job) return null;
  return {
    jobId,
    title: job.title,
    company: job.company.name,
    url: job.url,
    ready: jobId === 'job-1' && jobResume.current !== null,
    hasCover: jobId === 'job-1' && !!jobResume.current?.coverLetter,
    addedAt: '2026-10-29T12:00:00.000Z',
    number: 0,
    postingStatus: job.postingStatus,
    applicationStatus: job.applicationStatus,
  };
}

/** The queue as the API returns it: numbered 1, 2, 3 in its order. */
const numbered = () => applyQueue.map((item, i) => ({ ...item, number: i + 1 }));

/** Insights for a job when the user has a resume: some skills found, some missing. */
/** The review prompt the server gives once a reply is saved. */

export const INSIGHTS: JobInsights = {
  jobId: 'job-1',
  title: 'Senior Frontend Engineer',
  normalizedTitle: 'Frontend Engineer',
  language: 'de',
  languageDetected: false,
  germanRequired: true,
  germanLevel: 'B2',
  germanLevelEstimated: false,
  resumeLanguage: 'de',
  checkedAgainst: 'en',
  hasResume: true,
  languages: 'German A2, English C1',
  languagesCustom: false,
  skills: [
    { term: 'react', inResume: true, youHave: false, relatedTo: null },
    { term: 'graphql', inResume: false, youHave: false, relatedTo: null },
  ],
  keywords: [
    { term: 'microfrontends', inResume: false, youHave: false, relatedTo: null },
    { term: 'storybook', inResume: true, youHave: false, relatedTo: null },
  ],
  removed: [],
  skillsCoverage: 50,
  keywordsCoverage: 50,
  titleMatch: 100,
  score: 50,
  jobResume: null,
  prompt: 'Please tailor my resume for this job.\n- graphql',
  interviewPrompt: 'Please prepare me for an interview.\n- graphql',
  mockInterviewPrompt: "Let's do a mock interview.",
  mockInterviewPromptDe: "Let's do a mock interview. Run the whole interview in German.",
  interviewAt: null,
  interviewInCalendar: false,
  interviewPrep: null,
  stories: [],
  storiesInLetter: true,
};

/** The resume the test user saved for job-1, once they upload or paste one. */
export const SAVED_RESUME: JobResume = {
  text: '# Ada Lovelace\nFrontend Engineer\nBerlin | ada@example.com\n\n## Experience\n### Frontend Engineer | Acme\n01/2021 - today\n- Built dashboards in React and GraphQL\n\n## Skills\n- React, TypeScript',
  fileName: null,
  coverLetter: 'Dear Acme team, I build dashboards.',
  formAnswers: 'Why Acme: I like your product.',
  claudeAnswers: '{}',
  claudeCheck:
    '- Placed: graphql (Replace)\n- Stretches: (1) "Led the team": you were one of three. Keep, soften or drop? (2) React 19: only in a side project.\n- Ask me: Which year did you finish school?',
  updatedAt: '2026-10-28T12:00:00.000Z',
  skillsCoverage: 100,
  keywordsCoverage: 50,
  titleMatch: 100,
  score: 85,
  aiStatus: null,
  aiScore: null,
  aiError: null,
  aiMissing: [],
  aiTips: [],
  nowCovered: ['graphql'],
  stillMissing: ['microfrontends'],
  addedSkills: [],
  usedMaster: false,
  costCents: null,
  currency: 'EUR',
};

/** Claude's interview prep the test user saved for job-1. Tests start with nothing. */
/** The Job posts settings the test user saved (JSON text). Tests start with nothing saved. */
export const tableSettings: { current: string | null } = { current: null };

export const interviewPrep: { current: InterviewPrep | null } = { current: null };
export const interviewAt: { current: string | null } = { current: null };

/** What the test user saved for job-1. Tests start with nothing. */
export const jobResume: { current: JobResume | null } = { current: null };

/** Terms the test user removed with ×. Tests start with none. */
export const removedTerms: RemovedTerm[] = [];
/** Terms the user said they have ("I have it"), like the Skills list on My profile. */
export const haveTerms: string[] = [];

/** The test user's saved answers to Claude's questions. Tests start with none. */
export const savedAnswers: SavedAnswer[] = [];

/** The languages line the user edited for job-1; null = their profile's. */
/** The AI the user picked in Settings, and the keys they saved. */
export const me: {
  aiProvider: 'ANTHROPIC' | 'OPENAI' | 'GEMINI';
  keys: ('ANTHROPIC' | 'OPENAI' | 'GEMINI')[];
} = {
  aiProvider: 'ANTHROPIC',
  keys: ['ANTHROPIC'],
};

export const jobLanguages: { current: string | null } = { current: null };

/** The user's latest kits run; null = none yet. */
export const kitRun: { current: KitRun | null } = { current: null };
/** What "Write with my key" answers instead (a run still going, or one that stopped). */
export const kitRunChange: { current: Partial<KitRun> } = { current: {} };

/** INSIGHTS minus the removed terms, like the real API (score fixed at 80 once any is gone). */
function insightsNow(): JobInsights {
  const kept = (t: { term: string }) => !removedTerms.some((r) => r.term === t.term);
  const mark = <T extends { term: string; inResume: boolean }>(t: T) => ({
    ...t,
    youHave: !t.inResume && haveTerms.includes(t.term),
  });
  const skills = INSIGHTS.skills.map(mark);
  const keywords = INSIGHTS.keywords.map(mark);
  const common = {
    ...INSIGHTS,
    languages: jobLanguages.current ?? INSIGHTS.languages,
    languagesCustom: jobLanguages.current !== null,
    jobResume: jobResume.current,
    interviewPrep: interviewPrep.current,
    interviewAt: interviewAt.current,
  };
  if (removedTerms.length === 0 && haveTerms.length === 0) return common;
  return {
    ...common,
    skills: skills.filter(kept),
    keywords: keywords.filter(kept),
    removed: [...removedTerms],
    score: 80,
    prompt: haveTerms.length
      ? `${INSIGHTS.prompt}\nMUST: ${haveTerms.join(', ')}`
      : INSIGHTS.prompt,
  };
}

/** What the API answers for a job resume file it can't read. */
export const rejectJobResumeUpload = http.post(jobResumeUrl('job-1'), () =>
  HttpResponse.json(
    { statusCode: 400, message: 'Upload a PDF, Word (.docx), text or Markdown file' },
    { status: 400 },
  ),
);

/** A finished match, for tests that show the score. */
export const READY_MATCH: JobMatch = {
  jobId: 'job-1',
  status: 'READY',
  error: null,
  score: 72.4,
  keywordMatchBefore: 55,
  keywordMatch: 70,
  skillsCoverage: 80,
  titleMatch: 50,
  sectionCompleteness: 100,
  dateConsistency: null,
  missingKeywords: ['Kubernetes'],
  injectableKeywords: ['GraphQL'],
  recommendations: ['Add "Senior Frontend Engineer" to your headline.'],
  resumeFileName: 'ada.pdf',
  startedAt: '2026-10-27T12:00:00.000Z',
  finishedAt: '2026-10-27T12:01:30.000Z',
  outdated: false,
};

/** A finished tailored resume, for tests that show the downloads. */
export const READY_TAILORED: TailoredResume = {
  jobId: 'job-1',
  status: 'READY',
  error: null,
  score: 84,
  coverLetter: 'Dear Acme team,\n\nI would love to build your dashboard.',
  resumeFileName: 'ada.pdf',
  startedAt: '2026-10-27T12:00:00.000Z',
  finishedAt: '2026-10-27T12:02:00.000Z',
  outdated: false,
};

/** The test user's profile, with Application answers filled in. */
export const PROFILE: Profile = {
  firstName: '',
  lastName: '',
  gender: '',
  dateOfBirth: '',
  nationality: '',
  employmentType: '',
  workplacePreference: '',
  drivingLicence: '',
  customFields: [],
  headline: 'Frontend engineer',
  targetRoles: [],
  locations: [],
  skills: [],
  keywords: [],
  languages: ['German A2'],
  yearsExperience: 4,
  linkedinUrl: null,
  githubUrl: null,
  websiteUrl: null,
  resumeText: 'Ada Lovelace',
  resumeFileName: null,
  resumeLanguage: 'en',
  otherResumes: [],
  phone: '+49 151 0000000',
  address: 'Berlin, Germany',
  workPermit: 'EU Blue Card',
  noticePeriod: '1 month',
  salaryExpectation: '',
  relocation: '',
  applicationNotes: '',
  achievements: '',
  resumeMaxPages: 2,
  keepMySections: false,
  notifyNewMatches: true,
  fillSavedAnswers: true,
  showStretches: true,
  matchFitMin: 60,
  briefingOn: true,
  briefingAt: '07:30',
  weeklyReport: true,
  mailAutoStatus: true,
  autoNoReply: true,
  resumeSuggestions: [],
  resumeReviewPrompt: '',
  updatedAt: '2026-10-27T08:00:00.000Z',
};

/** A queued job that isn't on the dashboard's page, so the popup has to fetch it. */
export const OFF_PAGE_JOB_ID = 'job-elsewhere';

/** Job board keys the test user saved, for Find jobs › Extend job search. */
export const boardKeys: {
  kind: 'JOBHUNTER' | 'JSEARCH' | 'ADZUNA';
  last4: string;
  model: null;
  credits: number | null;
  updatedAt: string;
  paused: boolean;
}[] = [];

/** How many past searches the user ran: none means a first search, which looks back a week. */
export const syncRunCount = { current: 1 };

/** Your saved message templates (My profile › Message templates); tests fill it. */
export const messageTemplates: { kind: string; language: string; body: string }[] = [];

const handlers = [
  api.query('JobRewrite', () => HttpResponse.json({ data: { jobRewrite: rewrite.current } })),
  api.query('RewritePrompt', () =>
    HttpResponse.json({ data: { rewritePrompt: 'Rewrite my resume for this job.' } }),
  ),
  api.mutation('RewriteResume', ({ variables }) => {
    requests.push({ operation: 'RewriteResume', variables });
    if (!rewrite.error) rewrite.current = rewrite.next ?? REWRITE;
    if (rewrite.error)
      return HttpResponse.json({
        errors: [{ message: 'x', extensions: { apiCode: rewrite.error } }],
      });
    return HttpResponse.json({ data: { rewriteResume: rewrite.current } });
  }),
  api.mutation('SaveRewriteReply', ({ variables }) => {
    requests.push({ operation: 'SaveRewriteReply', variables });
    if (!rewrite.error) rewrite.current = REWRITE;
    if (rewrite.error)
      return HttpResponse.json({
        errors: [{ message: 'x', extensions: { apiCode: rewrite.error } }],
      });
    return HttpResponse.json({ data: { saveRewriteReply: rewrite.current } });
  }),
  api.mutation('ChooseRewrite', ({ variables }) => {
    requests.push({ operation: 'ChooseRewrite', variables });
    const line = variables['line'] as number | null;
    const keep = variables['keep'] as boolean;
    if (rewrite.current) {
      rewrite.current = {
        ...rewrite.current,
        changes: rewrite.current.changes.map((c) =>
          (line === null || c.line === line) && !c.blocked ? { ...c, keep } : c,
        ),
      };
    }
    if (rewrite.error)
      return HttpResponse.json({
        errors: [{ message: 'x', extensions: { apiCode: rewrite.error } }],
      });
    return HttpResponse.json({ data: { chooseRewrite: rewrite.current } });
  }),
  api.mutation('EditRewriteLine', ({ variables }) => {
    requests.push({ operation: 'EditRewriteLine', variables });
    if (rewrite.error)
      return HttpResponse.json({
        errors: [{ message: 'x', extensions: { apiCode: rewrite.error } }],
      });
    const line = variables['line'] as number;
    const text = variables['text'] as string;
    if (rewrite.current) {
      rewrite.current = {
        ...rewrite.current,
        preview: rewrite.current.preview.map((l) =>
          l.line === line ? { ...l, text, changed: true, mine: true } : l,
        ),
      };
    }
    return HttpResponse.json({ data: { editRewriteLine: rewrite.current } });
  }),
  api.mutation('AnswerFormQuestion', ({ variables }) => {
    requests.push({ operation: 'AnswerFormQuestion', variables });
    const question = variables['question'] as string;
    if (rewrite.error)
      return HttpResponse.json({
        errors: [{ message: 'x', extensions: { apiCode: rewrite.error } }],
      });
    const notice = /notice/i.test(question);
    return HttpResponse.json({
      data: {
        answerFormQuestion: {
          question,
          answer: notice ? '1 month' : 'I like your product.',
          source: notice ? 'PROFILE' : 'AI',
        },
      },
    });
  }),
  api.query('MessageTemplates', () =>
    HttpResponse.json({ data: { messageTemplates: [...messageTemplates] } }),
  ),
  api.query('Stories', () => HttpResponse.json({ data: { stories: [] } })),
  api.query('MyPoolKey', () => HttpResponse.json({ data: { myPoolKey: null } })),
  api.query('SyncRuns', () =>
    HttpResponse.json({
      data: {
        syncRuns: Array.from({ length: syncRunCount.current }, (_, i) => ({
          id: i + 1,
          source: 'ARBEITSAGENTUR',
          savedSearchId: null,
          startedAt: '2026-12-19T08:00:00.000Z',
          finishedAt: '2026-12-19T08:00:05.000Z',
          fetched: 10,
          created: 4,
          updated: 0,
          creditsCharged: 0,
          error: null,
          warnings: [],
          bySource: null,
        })),
      },
    }),
  ),
  api.mutation('SyncJobs', ({ variables }) => {
    requests.push({ operation: 'SyncJobs', variables });
    return HttpResponse.json({
      data: {
        syncJobs: {
          pages: 1,
          fetched: 12,
          created: 9,
          updated: 0,
          totalAvailable: null,
          hasMore: false,
          creditsRemaining: null,
          creditsCharged: 0,
          jobsAlreadyPaid: 0,
          newSince: null,
          resumed: false,
          merged: 0,
          warnings: ['greenhouse:stripe: 404 Not Found'],
          bySource: [
            { source: 'ARBEITSAGENTUR', fetched: 12, created: 9, merged: 0, skipped: null },
          ],
        },
      },
    });
  }),
  api.mutation('SetApiKeyPaused', ({ variables }) => {
    requests.push({ operation: 'SetApiKeyPaused', variables });
    const key = boardKeys.find((k) => k.kind === variables['kind']);
    if (key) key.paused = variables['paused'] as boolean;
    return HttpResponse.json({
      data: { setApiKeyPaused: { kind: variables['kind'], paused: variables['paused'] } },
    });
  }),
  api.mutation('CreateSavedSearch', ({ variables }) => {
    requests.push({ operation: 'CreateSavedSearch', variables });
    const input = variables['input'] as Record<string, unknown>;
    const saved = { ...savedSearches[0], ...input, id: 99 } as SavedSearch;
    savedSearches.push(saved);
    return HttpResponse.json({ data: { createSavedSearch: saved } });
  }),
  api.mutation('UpdateSavedSearch', ({ variables }) => {
    requests.push({ operation: 'UpdateSavedSearch', variables });
    const input = variables['input'] as Record<string, unknown>;
    const saved = { ...savedSearches[0], ...input, id: variables['id'] } as SavedSearch;
    return HttpResponse.json({ data: { updateSavedSearch: saved } });
  }),
  api.query('Job', ({ variables }) => {
    requests.push({ operation: 'Job', variables });
    const id = variables['id'] as string;
    const job =
      id === OFF_PAGE_JOB_ID
        ? { ...JOBS[0]!, id, title: 'Platform Engineer' }
        : JOBS.find((j) => j.id === id);
    return HttpResponse.json(
      job ? { data: { job } } : { errors: [{ message: 'Job not found' }], data: null },
    );
  }),
  api.query('JobAd', ({ variables }) => {
    requests.push({ operation: 'JobAd', variables });
    const job = JOBS.find((j) => j.id === variables['id']);
    return HttpResponse.json({
      data: { job: { id: variables['id'], description: job?.description ?? null } },
    });
  }),
  api.query('SavedSearches', () => HttpResponse.json({ data: { savedSearches } })),
  api.query('ImportBudget', () =>
    HttpResponse.json({ data: { importBudget: { used: 3, cap: 100 } } }),
  ),
  api.query('ApplyQueue', () => HttpResponse.json({ data: { myApplyQueue: numbered() } })),
  api.mutation('AddToApplyQueue', ({ variables }) => {
    requests.push({ operation: 'AddToApplyQueue', variables });
    for (const id of variables['jobIds'] as string[]) {
      const item = queueItem(id);
      if (item && !applyQueue.some((q) => q.jobId === id)) applyQueue.push(item);
    }
    return HttpResponse.json({ data: { addToApplyQueue: numbered() } });
  }),
  api.mutation('RemoveFromApplyQueue', ({ variables }) => {
    requests.push({ operation: 'RemoveFromApplyQueue', variables });
    const ids = variables['jobIds'] as string[];
    const kept = applyQueue.filter((q) => !ids.includes(q.jobId));
    applyQueue.splice(0, applyQueue.length, ...kept);
    return HttpResponse.json({ data: { removeFromApplyQueue: numbered() } });
  }),
  api.query('ApplyQueuePrompt', () => {
    const waiting = applyQueue.filter((q) => !q.ready);
    return HttpResponse.json({
      data: {
        applyQueuePrompt: {
          prompt: waiting.length
            ? `QUEUE PROMPT for ${waiting.map((q) => q.jobId).join(', ')}`
            : '',
          jobIds: waiting.map((q) => q.jobId),
          waiting: waiting.length,
        },
      },
    });
  }),
  api.mutation('SaveApplyQueueReply', ({ variables }) => {
    requests.push({ operation: 'SaveApplyQueueReply', variables });
    const text = variables['text'] as string;
    for (const q of applyQueue) if (text.includes(`JOB`) && text.includes(q.jobId)) q.ready = true;
    return HttpResponse.json({ data: { saveApplyQueueReply: numbered() } });
  }),
  // No kits run yet, until "Write with my key" writes them all at once (2 cents each, 20% saved).
  api.query('KitRun', () => HttpResponse.json({ data: { kitRun: kitRun.current } })),
  api.mutation('WriteApplyQueueKits', ({ variables }) => {
    requests.push({ operation: 'WriteApplyQueueKits', variables });
    const waiting = applyQueue.filter((q) => !q.ready);
    // A run still going has written none yet.
    if (!kitRunChange.current.running) for (const q of waiting) q.ready = true;
    kitRun.current = {
      running: false,
      total: waiting.length,
      done: waiting.length,
      written: waiting.length,
      failed: 0,
      reason: me.keys.length === 0 ? 'NO_KEY' : null,
      startedAt: '2026-11-26T13:00:00.000Z',
      jobId: null,
      usedMaster: 1,
      belowTarget: 0,
      costCents: 2 * waiting.length,
      currency: 'EUR',
      savedPercent: 20,
      ...kitRunChange.current,
    };
    return HttpResponse.json({ data: { writeApplyQueueKits: kitRun.current } });
  }),
  // Every job's link answers "still open" unless a test says otherwise.
  api.mutation('CheckJobStillOpen', ({ variables }) => {
    requests.push({ operation: 'CheckJobStillOpen', variables });
    const job = JOBS.find((j) => j.id === variables['id']) ?? JOBS[0]!;
    return HttpResponse.json({
      data: {
        checkJobStillOpen: {
          ...job,
          checkedAt: new Date().toISOString(),
          lastCheck: 'OPEN',
          checkReason: 'LOOKS_OPEN',
        },
      },
    });
  }),
  api.query('MyProfile', () => HttpResponse.json({ data: { myProfile: PROFILE } })),
  // By default nothing has been tailored yet.
  api.query('TailoredResume', () => HttpResponse.json({ data: { tailoredResume: null } })),
  api.mutation('TailorResume', ({ variables }) => {
    requests.push({ operation: 'TailorResume', variables });
    const pending: TailoredResume = {
      ...READY_TAILORED,
      jobId: variables['jobId'] as string,
      status: 'PENDING',
      score: null,
      coverLetter: null,
      finishedAt: null,
    };
    return HttpResponse.json({ data: { tailorResume: pending } });
  }),
  api.query('DocumentStyle', () =>
    HttpResponse.json({
      data: {
        documentStyle: {
          resumeTemplate: 'modern',
          coverLetterLayout: 'auto',
          accentColor: '1F4E79',
          font: 'auto',
          showPhoto: false,
          hasPhoto: false,
          picked: true,
          myDesign: null,
        },
      },
    }),
  ),
  api.query('DocumentTemplates', () =>
    HttpResponse.json({
      data: {
        documentTemplates: {
          resumeTemplates: [
            { id: 'classic', name: 'Classic', description: '' },
            { id: 'modern', name: 'Modern', description: '' },
            { id: 'compact', name: 'Compact', description: '' },
            { id: 'mine', name: 'My own Word file', description: '' },
          ],
          coverLetterLayouts: [],
          wordTemplate: {
            language: 'en',
            fileName: 'My-CV.docx',
            usable: true,
            sections: ['PROFILE', 'EXPERIENCE'],
            warnings: [],
          },
          designPrompt: '',
          rendererConfigured: true,
          rendererAvailable: true,
        },
      },
    }),
  ),
  api.query('ResumePdfCheck', ({ variables }) => {
    requests.push({ operation: 'ResumePdfCheck', variables });
    return HttpResponse.json({
      data: {
        resumePdfCheck: {
          jobId: variables['jobId'],
          template: variables['template'],
          items: [
            { code: 'PAGES', ok: false, detail: '3/2' },
            { code: 'TEXT', ok: true, detail: '412' },
            { code: 'NAME', ok: true, detail: 'User Example' },
            { code: 'EMAIL', ok: true, detail: 'user@example.com' },
            { code: 'DATES', ok: false, detail: '01/2020 – today' },
            { code: 'CHARACTERS', ok: true, detail: '' },
            { code: 'PLACEHOLDERS', ok: false, detail: '(fill in)' },
            { code: 'SKILLS', ok: true, detail: '' },
          ],
        },
      },
    });
  }),
  api.query('JobInsights', ({ variables }) =>
    HttpResponse.json({ data: { jobInsights: { ...insightsNow(), jobId: variables['jobId'] } } }),
  ),
  api.mutation('RemoveInsightTerm', ({ variables }) => {
    requests.push({ operation: 'RemoveInsightTerm', variables });
    const term = variables['term'] as string;
    const others = removedTerms.filter((r) => r.term !== term);
    removedTerms.splice(0, removedTerms.length, ...others, {
      term,
      everywhere: variables['everywhere'] === true,
    });
    return HttpResponse.json({ data: { removeInsightTerm: insightsNow() } });
  }),
  api.mutation('SaveJobResumeText', ({ variables }) => {
    requests.push({ operation: 'SaveJobResumeText', variables });
    jobResume.current = SAVED_RESUME;
    return HttpResponse.json({ data: { saveJobResumeText: insightsNow() } });
  }),
  api.mutation('EditJobResume', ({ variables }) => {
    requests.push({ operation: 'EditJobResume', variables });
    jobResume.current = {
      ...(jobResume.current ?? SAVED_RESUME),
      text: (variables['resume'] as string).trim(),
      coverLetter: (variables['coverLetter'] as string).trim(),
      formAnswers: (variables['formAnswers'] as string).trim(),
      updatedAt: '2026-11-05T12:00:00.000Z',
    };
    return HttpResponse.json({ data: { editJobResume: insightsNow() } });
  }),
  api.mutation('SaveCoverLetter', ({ variables }) => {
    requests.push({ operation: 'SaveCoverLetter', variables });
    jobResume.current = {
      ...(jobResume.current ?? SAVED_RESUME),
      coverLetter: (variables['coverLetter'] as string).trim(),
    };
    return HttpResponse.json({ data: { saveCoverLetter: insightsNow() } });
  }),
  api.mutation('SaveInterviewPrep', ({ variables }) => {
    requests.push({ operation: 'SaveInterviewPrep', variables });
    interviewPrep.current = {
      text: (variables['text'] as string).trim(),
      updatedAt: '2026-11-03T12:00:00.000Z',
    };
    return HttpResponse.json({ data: { saveInterviewPrep: insightsNow() } });
  }),
  api.mutation('SetInterviewDate', ({ variables }) => {
    requests.push({ operation: 'SetInterviewDate', variables });
    interviewAt.current = (variables['at'] as string | null) ?? null;
    return HttpResponse.json({ data: { setInterviewDate: insightsNow() } });
  }),
  api.mutation('DeleteInterviewPrep', ({ variables }) => {
    requests.push({ operation: 'DeleteInterviewPrep', variables });
    interviewPrep.current = null;
    return HttpResponse.json({ data: { deleteInterviewPrep: insightsNow() } });
  }),
  api.mutation('DeleteJobResume', ({ variables }) => {
    requests.push({ operation: 'DeleteJobResume', variables });
    jobResume.current = null;
    return HttpResponse.json({ data: { deleteJobResume: insightsNow() } });
  }),
  http.post(jobResumeUrl('job-1'), ({ request }) => {
    // jsdom's File and FormData don't survive Node's fetch intact (the name is lost), so check
    // the request is multipart without parsing it.
    const sent = request.headers.get('content-type')?.startsWith('multipart/form-data') ?? false;
    requests.push({ operation: 'UploadJobResume', variables: { sent } });
    jobResume.current = { ...SAVED_RESUME, fileName: 'resume-acme.pdf' };
    return HttpResponse.json(insightsNow(), { status: 201 });
  }),
  api.mutation('SetHaveTerm', ({ variables }) => {
    requests.push({ operation: 'SetHaveTerm', variables });
    const term = variables['term'] as string;
    const others = haveTerms.filter((t) => t !== term);
    haveTerms.splice(0, haveTerms.length, ...others, ...(variables['have'] ? [term] : []));
    if (jobResume.current && variables['have']) {
      const addedSkills = jobResume.current.addedSkills.filter((s) => s !== term);
      jobResume.current = { ...jobResume.current, addedSkills };
    }
    return HttpResponse.json({ data: { setHaveTerm: insightsNow() } });
  }),
  api.mutation('RemoveResumeSkill', ({ variables }) => {
    requests.push({ operation: 'RemoveResumeSkill', variables });
    const skill = variables['skill'] as string;
    if (jobResume.current) {
      jobResume.current = {
        ...jobResume.current,
        text: jobResume.current.text.replace(`, ${skill}`, ''),
        addedSkills: jobResume.current.addedSkills.filter((s) => s !== skill),
        updatedAt: '2026-11-26T12:00:00.000Z',
      };
    }
    return HttpResponse.json({ data: { removeResumeSkill: insightsNow() } });
  }),
  api.query('SavedAnswers', () => HttpResponse.json({ data: { savedAnswers: [...savedAnswers] } })),
  api.mutation('SaveAnswer', ({ variables }) => {
    requests.push({ operation: 'SaveAnswer', variables });
    const question = variables['question'] as string;
    const answer = variables['answer'] as string;
    const found = savedAnswers.find((a) => a.question === question);
    const row: SavedAnswer = {
      id: found?.id ?? savedAnswers.length + 1,
      question,
      answer,
      updatedAt: '2026-11-05T12:00:00.000Z',
    };
    savedAnswers.splice(0, savedAnswers.length, ...savedAnswers.filter((a) => a !== found), row);
    return HttpResponse.json({ data: { saveAnswer: row } });
  }),
  api.mutation('DeleteSavedAnswer', ({ variables }) => {
    requests.push({ operation: 'DeleteSavedAnswer', variables });
    const rest = savedAnswers.filter((a) => a.id !== variables['id']);
    savedAnswers.splice(0, savedAnswers.length, ...rest);
    return HttpResponse.json({ data: { deleteSavedAnswer: variables['id'] } });
  }),
  api.mutation('SaveClaudeAnswers', ({ variables }) => {
    requests.push({ operation: 'SaveClaudeAnswers', variables });
    if (jobResume.current) {
      jobResume.current = { ...jobResume.current, claudeAnswers: variables['answers'] as string };
    }
    return HttpResponse.json({ data: { saveClaudeAnswers: insightsNow() } });
  }),
  api.mutation('SetJobLanguages', ({ variables }) => {
    requests.push({ operation: 'SetJobLanguages', variables });
    const text = ((variables['languages'] as string | null) ?? '').trim();
    jobLanguages.current = text || null;
    return HttpResponse.json({ data: { setJobLanguages: insightsNow() } });
  }),
  api.mutation('MatchJobResume', ({ variables }) => {
    requests.push({ operation: 'MatchJobResume', variables });
    // The real server answers at once with PENDING, then finishes in the background.
    if (jobResume.current) jobResume.current = { ...jobResume.current, aiStatus: 'PENDING' };
    return HttpResponse.json({ data: { matchJobResume: insightsNow() } });
  }),
  api.mutation('RestoreInsightTerm', ({ variables }) => {
    requests.push({ operation: 'RestoreInsightTerm', variables });
    const others = removedTerms.filter((r) => r.term !== variables['term']);
    removedTerms.splice(0, removedTerms.length, ...others);
    return HttpResponse.json({ data: { restoreInsightTerm: insightsNow() } });
  }),
  // People Intelligence is off unless a test turns it on (people/PeoplePanel.test.tsx).
  api.query('PeopleEnabled', () => HttpResponse.json({ data: { peopleEnabled: false } })),
  // The AI score is on unless a test switches it off (Admin › Limits).
  api.query('AiScoreEnabled', () => HttpResponse.json({ data: { aiScoreEnabled: true } })),
  api.query('JobPeopleCounts', () => HttpResponse.json({ data: { jobPeopleCounts: [] } })),
  // Who is logged in, and the AI they picked in Settings (its copy-and-open buttons follow it).
  api.query('Me', () =>
    HttpResponse.json({
      data: {
        me: {
          id: 2,
          email: 'ada@example.com',
          name: 'Ada',
          role: 'USER',
          locale: 'en',
          aiProvider: me.aiProvider,
        },
      },
    }),
  ),
  // A Claude key is saved, so the AI score can run.
  api.query('MyApiKeys', () =>
    HttpResponse.json({
      data: {
        myApiKeys: [
          ...me.keys.map((kind) => ({
            kind,
            last4: 'abcd',
            model: null,
            credits: null,
            updatedAt: '2026-11-08T12:00:00.000Z',
          })),
          ...boardKeys,
        ],
      },
    }),
  ),
  // Resume-Matcher is running, so the AI parts are on.
  api.query('ResumeMatcherStatus', () =>
    HttpResponse.json({
      data: {
        resumeMatcherStatus: {
          configured: true,
          reachable: true,
          aiConfigured: null,
          aiHealthy: null,
          aiProvider: 'Claude',
          aiModel: 'claude-sonnet-5-5',
          message: 'Resume-Matcher is running.',
          error: null,
        },
      },
    }),
  ),
  // By default no job has been matched yet.
  api.query('JobMatch', () => HttpResponse.json({ data: { jobMatch: null } })),
  api.mutation('MatchJob', ({ variables }) => {
    requests.push({ operation: 'MatchJob', variables });
    const pending: JobMatch = {
      ...READY_MATCH,
      jobId: variables['jobId'] as string,
      status: 'PENDING',
      score: null,
      finishedAt: null,
    };
    return HttpResponse.json({ data: { matchJob: pending } });
  }),
  api.query('JobsPage', ({ variables }) => {
    requests.push({ operation: 'JobsPage', variables });
    const filter = variables['filter'] as
      | {
          hidden?: boolean;
          skipped?: boolean;
          applicationStatuses?: ApplicationStatus[];
          createdAfter?: string;
        }
      | undefined;
    const createdAfter = filter?.createdAfter;
    // The Skipped view: two jobs your rules held back, one for each reason.
    if (filter?.skipped) {
      const skippedRows = JOBS.slice(0, 2).map((job, i) => ({
        ...job,
        description: undefined,
        skipReason: i === 0 ? 'EXCLUDED_TITLE' : 'GERMAN_LEVEL',
      }));
      return HttpResponse.json({
        data: { jobsPage: { items: skippedRows, total: 2, page: 1, pageSize: 25 } },
      });
    }
    const showHidden = filter?.hidden ?? false;
    const statuses = filter?.applicationStatuses ?? [];
    const items = JOBS.filter(
      (job) =>
        !deletedIds.has(job.id) &&
        hiddenIds.has(job.id) === showHidden &&
        (statuses.length === 0 || statuses.includes(job.applicationStatus)) &&
        (!createdAfter || job.createdAt > createdAfter),
    );
    // Like the API: table pages come without the ad text, the popup loads it (JobAd).
    const rows = items.map((job) => ({ ...job, description: undefined }));
    return HttpResponse.json({
      data: { jobsPage: { items: rows, total: rows.length, page: 1, pageSize: 25 } },
    });
  }),
  api.query('MyTableSettings', () =>
    HttpResponse.json({ data: { myTableSettings: tableSettings.current } }),
  ),
  api.mutation('SaveTableSettings', ({ variables }) => {
    requests.push({ operation: 'SaveTableSettings', variables });
    tableSettings.current = variables['settings'] as string;
    return HttpResponse.json({ data: { saveTableSettings: true } });
  }),
  // By default this is your first visit, so nothing is New.
  api.mutation('StartJobsVisit', () => HttpResponse.json({ data: { startJobsVisit: null } })),
  api.mutation('RecalculateFit', () => {
    requests.push({ operation: 'RecalculateFit', variables: {} });
    return HttpResponse.json({ data: { recalculateFit: JOBS.length } });
  }),
  api.query('AlertJobs', () =>
    HttpResponse.json({
      data: {
        alertJobs: {
          on: alertSkipped.count > 0,
          skipped: alertSkipped.count,
          checkedAt: null,
          senders: [],
        },
      },
    }),
  ),
  api.query('SkipRules', () => HttpResponse.json({ data: { skipRules: { ...skipRules } } })),
  api.mutation('SetSkipRules', ({ variables }) => {
    requests.push({ operation: 'SetSkipRules', variables });
    Object.assign(skipRules, variables['input']);
    return HttpResponse.json({ data: { setSkipRules: { ...skipRules } } });
  }),
  api.query('ChromeJobs', () =>
    HttpResponse.json({
      data: {
        chromeJobs: (() => {
          // Deleted jobs leave the list, like the API.
          const left = chromeJobs.filter((job) => !deletedIds.has(job.jobId));
          return { total: left.length, batch: left.slice(0, 10) };
        })(),
      },
    }),
  ),
  api.query('WatchSuggestions', () =>
    HttpResponse.json({ data: { watchSuggestions: watchSuggestions } }),
  ),
  api.mutation('WatchCompany', ({ variables }) => {
    requests.push({ operation: 'WatchCompany', variables });
    const at = watchSuggestions.findIndex((item) => item.companyId === variables['companyId']);
    watchSuggestions.splice(at, 1);
    return HttpResponse.json({ data: { watchCompany: 'Backend Berlin' } });
  }),
  api.mutation('DismissWatchSuggestion', ({ variables }) => {
    requests.push({ operation: 'DismissWatchSuggestion', variables });
    const at = watchSuggestions.findIndex((item) => item.companyId === variables['companyId']);
    watchSuggestions.splice(at, 1);
    return HttpResponse.json({ data: { dismissWatchSuggestion: true } });
  }),
  api.query('HiddenJobCount', () =>
    HttpResponse.json({ data: { hiddenJobCount: hiddenIds.size } }),
  ),
  api.mutation('HideJob', ({ variables }) => {
    requests.push({ operation: 'HideJob', variables });
    hiddenIds.add(variables['id'] as string);
    // Like the API: a hidden job leaves the Apply queue.
    const at = applyQueue.findIndex((q) => q.jobId === variables['id']);
    if (at >= 0) applyQueue.splice(at, 1);
    return HttpResponse.json({ data: { hideJob: true } });
  }),
  api.mutation('DeleteJobs', ({ variables }) => {
    requests.push({ operation: 'DeleteJobs', variables });
    const ids = variables['ids'] as string[];
    for (const id of ids) deletedIds.add(id);
    return HttpResponse.json({ data: { deleteJobs: ids.length } });
  }),
  // Like the API: a job with a status is "tracked", and loses its status when deleted.
  api.query('JobDeleteImpact', ({ variables }) => {
    const ids = new Set(variables['ids'] as string[]);
    const mine = JOBS.filter((job) => ids.has(job.id));
    const tracked = mine.filter((job) => job.applicationStatus !== 'NONE').length;
    return HttpResponse.json({
      data: {
        jobDeleteImpact: {
          jobs: mine.length,
          untouched: mine.length - tracked,
          tracked,
          kits: tracked,
          contacts: 0,
          messages: 0,
        },
      },
    });
  }),
  api.mutation('UnhideJob', ({ variables }) => {
    requests.push({ operation: 'UnhideJob', variables });
    hiddenIds.delete(variables['id'] as string);
    return HttpResponse.json({ data: { unhideJob: true } });
  }),
  api.query('JobFilterOptions', () =>
    HttpResponse.json({ data: { jobFilterOptions: FILTER_OPTIONS } }),
  ),
  // Gmail sending is off unless a test turns it on.
  api.query('GmailSending', () =>
    HttpResponse.json({
      data: { gmailSending: { enabled: false, leftToday: 20, dailyLimit: 20 } },
    }),
  ),
  api.query('GmailStatus', () =>
    HttpResponse.json({
      data: {
        gmailStatus: {
          configured: gmailAccounts.configured,
          accounts: Array.from({ length: gmailAccounts.count }, (_, i) => ({
            id: i + 1,
            email: `me${String(i)}@gmail.com`,
            connectedAt: '2026-11-01T08:00:00.000Z',
            lastSyncAt: null,
            lastError: null,
            sendGrantedAt: null,
          })),
        },
      },
    }),
  ),
  api.mutation('SyncGmail', () => {
    requests.push({ operation: 'SyncGmail', variables: {} });
    return HttpResponse.json({
      data: {
        syncGmail: {
          moved: 0,
          accounts: gmailAccounts.count,
          suggestions: gmailAccounts.found,
          warnings: [],
        },
      },
    });
  }),
  api.query('MailSuggestions', () =>
    HttpResponse.json({ data: { mailSuggestions: [...mailSuggestions] } }),
  ),
  api.mutation('ApproveMailSuggestion', ({ variables }) => {
    requests.push({ operation: 'ApproveMailSuggestion', variables });
    const index = mailSuggestions.findIndex((item) => item.id === variables['id']);
    const [item] = index < 0 ? [] : mailSuggestions.splice(index, 1);
    if (item) {
      for (const app of applications) {
        if (app.job.id === item.jobId) app.status = item.status;
      }
    }
    return HttpResponse.json({ data: { approveMailSuggestion: true } });
  }),
  api.mutation('DismissMailSuggestion', ({ variables }) => {
    requests.push({ operation: 'DismissMailSuggestion', variables });
    const index = mailSuggestions.findIndex((item) => item.id === variables['id']);
    if (index >= 0) mailSuggestions.splice(index, 1);
    return HttpResponse.json({ data: { dismissMailSuggestion: true } });
  }),
  api.query('MyApplications', () => HttpResponse.json({ data: { myApplications: applications } })),
  api.query<{ jobTrust: JobTrust }, { id: string }>('JobTrust', ({ variables }) =>
    HttpResponse.json({ data: { jobTrust: trust.get(variables.id) ?? NO_SIGNS } }),
  ),
  api.query('OfferNote', () => HttpResponse.json({ data: { offerNote: offerNote.current } })),
  api.mutation('SetOfferAmount', ({ variables }) => {
    requests.push({ operation: 'SetOfferAmount', variables });
    const amount = variables['amount'] as number | null;
    offerNote.current = {
      ...offerNote.current!,
      offerAmount: amount,
      place: amount === null ? null : 'BELOW_MIDDLE',
    };
    return HttpResponse.json({ data: { setOfferAmount: offerNote.current } });
  }),
  api.mutation('RewriteOfferNotes', ({ variables }) => {
    requests.push({ operation: 'RewriteOfferNotes', variables });
    offerNote.current = { ...offerNote.current!, aiWritten: true, notes: 'New AI notes' };
    return HttpResponse.json({ data: { rewriteOfferNotes: offerNote.current } });
  }),
  api.query('SalaryResearch', () =>
    HttpResponse.json({ data: { salaryResearch: salary.current ?? NO_SALARIES } }),
  ),
  api.query('Funnel', () =>
    HttpResponse.json({ data: { funnel: funnel.current ?? funnelFrom(applications) } }),
  ),
  api.mutation('MarkFollowedUp', ({ variables }) => {
    requests.push({ operation: 'MarkFollowedUp', variables });
    for (const app of applications) {
      if (app.job.id === variables['jobId']) {
        app.followUpDue = false;
        app.followedUpAt = '2026-11-03T12:00:00.000Z';
      }
    }
    return HttpResponse.json({ data: { markFollowedUp: applications } });
  }),
  api.mutation('UpdateJobStatus', ({ variables }) => {
    requests.push({ operation: 'UpdateJobStatus', variables });
    const id = variables['id'] as string;
    const status = variables['status'] as ApplicationStatus;
    const index = applications.findIndex((app) => app.job.id === id);
    const job = JOBS.find((j) => j.id === id);
    if (index >= 0) applications.splice(index, 1);
    if (!['NONE', 'SAVED'].includes(status)) {
      const kept = applyQueue.filter((q) => q.jobId !== id);
      applyQueue.splice(0, applyQueue.length, ...kept);
    }
    if (status !== 'NONE' && job) {
      const updatedAt = '2026-10-27T12:00:00.000Z';
      applications.unshift({
        status,
        updatedAt,
        followedUpAt: null,
        followUpDue: false,
        job: { ...job, applicationStatus: status },
      });
    }
    return HttpResponse.json({
      data: { updateJobStatus: { id: variables['id'], applicationStatus: variables['status'] } },
    });
  }),
];

// MSW intercepts fetch() in tests, so the real GraphQL client runs against fake responses.
export const server = setupServer(...handlers);
