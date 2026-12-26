import type { SetupStepId } from '../api/setupProgress';
import type { ApiKeyKind } from '../api/types';
import type { LinkId } from './links';

/**
 * Where each service gives you a key. One list for the web and the phone, so the "Get a key"
 * links never differ between them.
 */
export const KEY_SIGNUP: Record<ApiKeyKind, string> = {
  THEJOBSAPI: 'https://thejobsapi.com/sign-up',
  JOBHUNTER: 'https://jobspipe.dev',
  JSEARCH: 'https://app.openwebninja.com/api/jsearch',
  ADZUNA: 'https://developer.adzuna.com/signup',
  ANTHROPIC: 'https://console.anthropic.com/settings/keys',
  OPENAI: 'https://platform.openai.com/api-keys',
  GEMINI: 'https://aistudio.google.com/apikey',
  NOVA: 'https://nova.amazon.com/dev',
  HUNTER: 'https://hunter.io/api',
  BRAVE: 'https://api-dashboard.search.brave.com/app/keys',
};

/**
 * The places in the app a guide can send you to. The web and the phone each turn a place into
 * their own address or screen (and their own name for it), so a moved page is fixed in one spot.
 */
export const APP_PLACES = [
  'keys',
  'google',
  'account',
  'personal',
  'applications',
  'achievements',
  'never',
  'stories',
  'templates',
  'resume',
  'jobMarket',
  'savedSearches',
  'applyQueue',
  'welcome',
] as const;

export type AppPlace = (typeof APP_PLACES)[number];

/** The headings of the All guides list, in this order. */
export const GUIDE_GROUPS = [
  'keys',
  'google',
  'jobs',
  'resume',
  'people',
  'account',
  'admin',
] as const;

export type GuideGroup = (typeof GUIDE_GROUPS)[number];

/**
 * A guide: a title, a short text and 1 to 3 steps (their words live in the shared EN/DE text,
 * Guide.<id>), a button to the place in the app, and, for a key, a button to the site that gives
 * the key. `links` adds buttons to other sites.
 */
export interface Guide {
  group: GuideGroup;
  place?: AppPlace;
  /** The key the guide is about: adds "Get a key" for that service. */
  key?: ApiKeyKind;
  links?: readonly LinkId[];
  /** Only for admins: hidden from everyone else in the All guides list. */
  admin?: boolean;
  /** Only on the website (the phone has no Chrome or bookmarks bar). */
  webOnly?: boolean;
}

export const GUIDES = {
  // Keys and AI
  aiKey: { group: 'keys', place: 'keys', key: 'GEMINI' },
  claudeKey: { group: 'keys', place: 'keys', key: 'ANTHROPIC' },
  openaiKey: { group: 'keys', place: 'keys', key: 'OPENAI' },
  novaKey: { group: 'keys', place: 'keys', key: 'NOVA' },
  backupAi: { group: 'keys', place: 'keys', key: 'GEMINI' },
  theJobsApiKey: { group: 'keys', place: 'keys', key: 'THEJOBSAPI' },
  jobsPipeKey: { group: 'keys', place: 'keys', key: 'JOBHUNTER' },
  poolKey: { group: 'keys', place: 'keys' },
  jsearchKey: { group: 'keys', place: 'keys', key: 'JSEARCH' },
  adzunaKey: { group: 'keys', place: 'keys', key: 'ADZUNA' },
  savedKeys: { group: 'keys', place: 'keys' },
  // Google and Gmail
  google: { group: 'google', place: 'google', links: ['googleAccess'] },
  gmailRead: { group: 'google', place: 'google', links: ['googleAccess'] },
  gmailSend: { group: 'google', place: 'google', links: ['googleAccess'] },
  calendar: { group: 'google', place: 'google', links: ['googleAccess'] },
  emailAlerts: {
    group: 'google',
    place: 'google',
    links: ['linkedinJobs', 'indeed', 'stepstone'],
  },
  // Find jobs
  freeSources: { group: 'jobs', place: 'jobMarket', links: ['arbeitsagentur'] },
  saveSearch: { group: 'jobs', place: 'jobMarket' },
  autopilot: { group: 'jobs', place: 'savedSearches', key: 'GEMINI' },
  applyQueue: { group: 'jobs', place: 'applyQueue' },
  claudeChrome: {
    group: 'jobs',
    links: ['claudeInChrome', 'chromeStore'],
    webOnly: true,
  },
  jobHunterButton: { group: 'jobs', place: 'jobMarket', webOnly: true },
  setup: { group: 'jobs', place: 'welcome' },
  // Resume and profile
  resume: { group: 'resume', place: 'resume' },
  resumeMatch: { group: 'resume', place: 'keys', key: 'GEMINI' },
  personal: { group: 'resume', place: 'personal' },
  applications: { group: 'resume', place: 'applications' },
  achievements: { group: 'resume', place: 'achievements' },
  never: { group: 'resume', place: 'never' },
  storyBank: { group: 'resume', place: 'stories' },
  templates: { group: 'people', place: 'templates' },
  // People
  peopleWays: { group: 'people', place: 'keys', key: 'HUNTER' },
  hunterKey: { group: 'people', place: 'keys', key: 'HUNTER' },
  braveKey: { group: 'people', place: 'keys', key: 'BRAVE' },
  linkedinSearch: { group: 'people' },
  account: { group: 'people', place: 'account' },
  // Account
  twoStep: { group: 'account', place: 'account' },
  jobCleanup: { group: 'account', place: 'account' },
  exportData: { group: 'account', place: 'account' },
  // Admin
  adminPeople: { group: 'admin', admin: true },
  adminGmailSend: { group: 'admin', admin: true },
  adminKeyPool: { group: 'admin', admin: true, key: 'JOBHUNTER' },
  adminLimits: { group: 'admin', admin: true },
  adminQueues: { group: 'admin', admin: true },
  adminAiScore: { group: 'admin', admin: true },
} as const satisfies Record<string, Guide>;

export type GuideId = keyof typeof GUIDES;

/** Every guide, in the order of the All guides list. */
export const GUIDE_IDS = Object.keys(GUIDES) as GuideId[];

/** The guide's settings, typed loosely so optional fields can be read on any guide. */
export function guideOf(id: GuideId): Guide {
  return GUIDES[id];
}

/** The guides one person sees in the All guides list: admin guides for admins only. */
export function guidesFor({ admin, web }: { admin: boolean; web: boolean }): GuideId[] {
  return GUIDE_IDS.filter((id) => {
    const guide = guideOf(id);
    return (admin || !guide.admin) && (web || !guide.webOnly);
  });
}

/** The guide for each kind of key: how to get it and where to paste it. */
export const KEY_GUIDE: Record<ApiKeyKind, GuideId> = {
  THEJOBSAPI: 'theJobsApiKey',
  JOBHUNTER: 'jobsPipeKey',
  JSEARCH: 'jsearchKey',
  ADZUNA: 'adzunaKey',
  ANTHROPIC: 'claudeKey',
  OPENAI: 'openaiKey',
  GEMINI: 'aiKey',
  NOVA: 'novaKey',
  HUNTER: 'hunterKey',
  BRAVE: 'braveKey',
};

/** The guide for each set-up step: why it matters and how to do it. */
export const STEP_GUIDE: Record<SetupStepId, GuideId> = {
  resume: 'resume',
  design: 'resume',
  achievements: 'achievements',
  stories: 'storyBank',
  templates: 'templates',
  personal: 'personal',
  ai: 'aiKey',
  sources: 'freeSources',
  autopilot: 'autopilot',
  people: 'peopleWays',
  google: 'google',
};

/** Error codes whose fix is in another place: the error shows that guide's button. */
const ERROR_GUIDES: Record<string, GuideId> = {
  AI_KEY_MISSING: 'aiKey',
  AI_SCORE_NEEDS_OTHER_AI: 'aiKey',
  NO_JOB_INFO: 'aiKey',
  AI_BACKUP_INVALID: 'backupAi',
  BRAVE_KEY_MISSING: 'braveKey',
  HUNTER_KEY_MISSING: 'hunterKey',
  BRAVE_KEY_REJECTED: 'braveKey',
  THEJOBSAPI_KEY_MISSING: 'theJobsApiKey',
  THEJOBSAPI_KEY_REJECTED: 'theJobsApiKey',
  JSEARCH_KEY_MISSING: 'jsearchKey',
  JSEARCH_KEY_REJECTED: 'jsearchKey',
  ADZUNA_KEY_MISSING: 'adzunaKey',
  ADZUNA_KEY_REJECTED: 'adzunaKey',
  JOBHUNTER_TOKEN_MISSING: 'jobsPipeKey',
  JOBHUNTER_TOKEN_REJECTED: 'jobsPipeKey',
  POOL_LIMIT_REACHED: 'jobsPipeKey',
  GMAIL_SEND_NOT_ALLOWED: 'gmailSend',
  GMAIL_SEND_REVOKED: 'gmailSend',
  CONTACT_SUPPRESSED: 'account',
};

/** The guide that fixes this error code, if the fix is somewhere else in the app. */
export function guideForError(code: string | null | undefined): GuideId | null {
  return (code && ERROR_GUIDES[code]) || null;
}
