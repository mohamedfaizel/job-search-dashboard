import type { ApiKeyKind } from './types';

/**
 * Where each service gives you a key. One list for the web and the phone, so the "Get a key"
 * links never differ between them.
 */
export const KEY_SIGNUP: Record<ApiKeyKind, string> = {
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
 * their own address or screen, so a moved page is fixed in one spot.
 */
export type AppPlace =
  | 'keys'
  | 'google'
  | 'account'
  | 'personal'
  | 'applications'
  | 'achievements'
  | 'never'
  | 'resume'
  | 'jobMarket';

/**
 * A guide tooltip: a title, a short text and 1 to 3 steps (their words live in the EN/DE text
 * files under Guide.<id>), a button to the place in the app, and, for a key, a button to the
 * site that gives the key.
 */
export interface Guide {
  place: AppPlace;
  /** The key the guide is about: adds "Get a key" for that service. */
  key?: ApiKeyKind;
}

export const GUIDES = {
  aiKey: { place: 'keys', key: 'GEMINI' },
  braveKey: { place: 'keys', key: 'BRAVE' },
  hunterKey: { place: 'keys', key: 'HUNTER' },
  jsearchKey: { place: 'keys', key: 'JSEARCH' },
  adzunaKey: { place: 'keys', key: 'ADZUNA' },
  jobsPipeKey: { place: 'keys', key: 'JOBHUNTER' },
  savedKeys: { place: 'keys' },
  google: { place: 'google' },
  account: { place: 'account' },
  personal: { place: 'personal' },
  applications: { place: 'applications' },
  achievements: { place: 'achievements' },
  never: { place: 'never' },
  resume: { place: 'resume' },
} as const satisfies Record<string, Guide>;

export type GuideId = keyof typeof GUIDES;

/** Error codes whose fix is in another place: the error shows that guide's button. */
const ERROR_GUIDES: Record<string, GuideId> = {
  AI_KEY_MISSING: 'aiKey',
  AI_SCORE_NEEDS_OTHER_AI: 'aiKey',
  NO_JOB_INFO: 'aiKey',
  BRAVE_KEY_MISSING: 'braveKey',
  HUNTER_KEY_MISSING: 'hunterKey',
  BRAVE_KEY_REJECTED: 'braveKey',
  JSEARCH_KEY_MISSING: 'jsearchKey',
  JSEARCH_KEY_REJECTED: 'jsearchKey',
  ADZUNA_KEY_MISSING: 'adzunaKey',
  ADZUNA_KEY_REJECTED: 'adzunaKey',
  JOBHUNTER_TOKEN_MISSING: 'jobsPipeKey',
  JOBHUNTER_TOKEN_REJECTED: 'jobsPipeKey',
  POOL_LIMIT_REACHED: 'jobsPipeKey',
  GMAIL_SEND_NOT_ALLOWED: 'google',
  GMAIL_SEND_REVOKED: 'google',
  CONTACT_SUPPRESSED: 'account',
};

/** The guide that fixes this error code, if the fix is somewhere else in the app. */
export function guideForError(code: string | null | undefined): GuideId | null {
  return (code && ERROR_GUIDES[code]) || null;
}
