import type { AiProvider, ApiKeyKind, GuideId } from '@jobsearch/data';
import { KEY_GUIDE } from '@jobsearch/data';

/** The three groups the API keys page shows its services in. */
export type ServiceGroup = 'sources' | 'ai' | 'people';
export const GROUPS: readonly ServiceGroup[] = ['sources', 'ai', 'people'];

/**
 * One service on the API keys page. `kind` is the key it needs; a service without one is
 * "Always on" (it needs no key) or, for Resume-Matcher, a status the app checks by itself.
 */
export interface KeyService {
  /** Also the name of its words in `Settings.keys.list.names` and `.desc`. */
  id: string;
  group: ServiceGroup;
  /** Two letters for the small logo tile. */
  initials: string;
  kind?: ApiKeyKind;
  /** The AI this key belongs to, so it can be the one in use. */
  ai?: AiProvider;
  /** Needs no key: always on, so it has no button. */
  always?: boolean;
  /** Not a key: Resume-Matcher, which only shows its status. */
  matcher?: boolean;
}

/**
 * Every service the page knows. A new job board or AI is one more line here, plus its name and
 * short description in English and German (`Settings.keys.list`), and its own key box.
 */
export const KEY_SERVICES: readonly KeyService[] = [
  { id: 'JOBHUNTER', group: 'sources', initials: 'JP', kind: 'JOBHUNTER' },
  { id: 'JSEARCH', group: 'sources', initials: 'JS', kind: 'JSEARCH' },
  { id: 'ADZUNA', group: 'sources', initials: 'AZ', kind: 'ADZUNA' },
  { id: 'ARBEITSAGENTUR', group: 'sources', initials: 'BA', always: true },
  { id: 'ARBEITNOW', group: 'sources', initials: 'AN', always: true },
  { id: 'COMPANY_BOARDS', group: 'sources', initials: 'CB', always: true },
  { id: 'ANTHROPIC', group: 'ai', initials: 'C', kind: 'ANTHROPIC', ai: 'ANTHROPIC' },
  { id: 'OPENAI', group: 'ai', initials: 'OA', kind: 'OPENAI', ai: 'OPENAI' },
  { id: 'GEMINI', group: 'ai', initials: 'G', kind: 'GEMINI', ai: 'GEMINI' },
  { id: 'NOVA', group: 'ai', initials: 'N', kind: 'NOVA', ai: 'NOVA' },
  { id: 'MATCHER', group: 'ai', initials: 'RM', matcher: true },
  { id: 'HUNTER', group: 'people', initials: 'H', kind: 'HUNTER' },
  { id: 'BRAVE', group: 'people', initials: 'B', kind: 'BRAVE' },
];

/** The service with this id. */
export function serviceById(id: string): KeyService {
  const found = KEY_SERVICES.find((service) => service.id === id);
  if (!found) throw new Error(`Unknown key service ${id}`);
  return found;
}

/** The guide for a service: how to get its key, or for a free one, how to use it. */
export function serviceGuide(service: KeyService): GuideId {
  if (service.kind) return KEY_GUIDE[service.kind];
  return service.matcher ? 'resumeMatch' : 'freeSources';
}
