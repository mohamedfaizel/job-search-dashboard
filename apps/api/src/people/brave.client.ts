import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ContactRoleKind } from '../generated/prisma/client';
import { roleKindFromTitle } from './indicators';
import { nameKey } from './name-key';

const DEFAULT_URL = 'https://api.search.brave.com/res/v1';
/** At most this many people per search (Brave allows 20 results; the mockup shows 10). */
export const BRAVE_RESULTS = 10;
const MAX_TITLE = 120;

/** Why Brave gave nothing. Each becomes an error code the screens translate. */
export type BraveProblem = 'KEY_INVALID' | 'NO_CREDITS' | 'BUSY' | 'UNREACHABLE';

export class BraveError extends Error {
  constructor(readonly problem: BraveProblem) {
    super(`Brave: ${problem}`);
  }
}

/** One web result in Brave's answer. Every field may be missing. */
export interface BraveResult {
  title?: string | null;
  url?: string | null;
  description?: string | null;
}

interface WebSearchAnswer {
  web?: { results?: BraveResult[] | null } | null;
}

/** A LinkedIn profile Brave listed: shown once, never saved (Brave's terms). */
export interface WebPerson {
  name: string;
  nameKey: string;
  title: string | null;
  url: string;
  roleKind: ContactRoleKind;
}

/** Legal endings that only make a search miss ("Acme GmbH & Co. KG" -> "Acme"). */
const LEGAL_ENDING =
  /(?:[\s,]+(?:gmbh|ag|se|kg|kgaa|mbh|ug|e\.?\s?v\.?|inc\.?|ltd\.?|llc|plc|co\.?|&|und|haftungsbeschränkt|\(haftungsbeschränkt\)))+\s*$/iu;

/** The roles that hire, in English and German: the same words as the Search Google button. */
const HIRING_ROLES =
  '(recruiter OR "talent acquisition" OR "hiring manager" OR "head of" OR "team lead" OR teamleiter OR personalreferent)';

/** The company name without its legal ending or quotes, so the exact-name search finds it. */
export function searchName(company: string): string {
  return company.replace(LEGAL_ENDING, '').replace(/"/g, '').trim() || company.trim();
}

/** Only public LinkedIn profiles (linkedin.com/in/...), any country subdomain. */
export function profileLink(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    const linkedin = url.hostname === 'linkedin.com' || url.hostname.endsWith('.linkedin.com');
    if (url.protocol !== 'https:' || !linkedin || !/^\/in\/[^/]+/.test(url.pathname)) return null;
    url.search = '';
    url.hash = '';
    return url.toString();
  } catch {
    return null;
  }
}

/** Brave marks the words that matched with <strong>; we only want the plain text. */
function plain(text: string): string {
  return text
    .replace(/<[^>]*>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Reads a name and a job title from a result title such as
 * "Anna Beispiel – Talent Acquisition Partner – Nordlicht | LinkedIn". No AI: the first part is
 * the name, the next one (if any) the title. A first part that is not a first and last name is
 * dropped, so a company page or a post never becomes a "person".
 */
export function personFromResult(result: BraveResult): WebPerson | null {
  const url = profileLink(result.url);
  if (!url || !result.title) return null;
  const title = plain(result.title).replace(/\s*[|·]\s*LinkedIn.*$/i, '');
  const parts = title
    .split(/\s+[–—-]\s+/)
    .map((p) => p.trim())
    .filter(Boolean);
  const name = (parts[0] ?? '').replace(/,.*$/, '').trim();
  const key = nameKey(name);
  const words = key.split(' ');
  if (words.length < 2 || words.length > 4 || /\d|@|linkedin/i.test(name)) return null;
  const role = parts.slice(1).join(' – ').slice(0, MAX_TITLE) || null;
  return { name, nameKey: key, title: role, url, roleKind: roleKindFromTitle(role) };
}

/** Profiles from Brave's results: one per person, in Brave's order, at most BRAVE_RESULTS. */
export function webPeople(results: BraveResult[] | null | undefined): WebPerson[] {
  const seen = new Set<string>();
  const out: WebPerson[] = [];
  for (const result of results ?? []) {
    const person = personFromResult(result);
    if (!person || seen.has(person.nameKey)) continue;
    seen.add(person.nameKey);
    out.push(person);
    if (out.length === BRAVE_RESULTS) break;
  }
  return out;
}

/**
 * Talks to the Brave Search API with the user's own key (Settings > API keys). The key goes in a
 * header, never in the address, so it can't end up in a log. The app asks Brave only; it never
 * opens a LinkedIn page.
 */
@Injectable()
export class BraveClient {
  constructor(private readonly config: ConfigService) {}

  private base(): string {
    return (this.config.get<string>('BRAVE_API_URL') ?? DEFAULT_URL).replace(/\/+$/, '');
  }

  /** One web search: one request of the user's Brave plan. */
  async search(key: string, query: string, count = BRAVE_RESULTS): Promise<BraveResult[]> {
    const params = new URLSearchParams({ q: query, count: String(count), extra_snippets: 'false' });
    const res = await fetch(`${this.base()}/web/search?${params.toString()}`, {
      headers: { Accept: 'application/json', 'X-Subscription-Token': key },
      signal: AbortSignal.timeout(15_000),
    }).catch(() => {
      throw new BraveError('UNREACHABLE');
    });
    if (!res.ok) throw new BraveError(await problemOf(res));
    const answer = (await res.json()) as WebSearchAnswer;
    return answer.web?.results ?? [];
  }

  /** LinkedIn profiles of recruiters and team leads at this company. */
  async linkedInPeople(key: string, company: string): Promise<WebPerson[]> {
    // Ask for twice as many: some results are posts or company pages and are dropped.
    const query = `site:linkedin.com/in "${searchName(company)}" ${HIRING_ROLES}`;
    return webPeople(await this.search(key, query, BRAVE_RESULTS * 2));
  }
}

/**
 * Brave's error in our words. A wrong, inactive or deleted key is 401, 403 or 422; no money or
 * no monthly quota left is 402 or 429 QUOTA_LIMITED; any other 429 means "too fast, try again".
 */
export async function problemOf(res: Response): Promise<BraveProblem> {
  if ([401, 403, 422].includes(res.status)) return 'KEY_INVALID';
  if (res.status === 402) return 'NO_CREDITS';
  if (res.status !== 429) return 'UNREACHABLE';
  const body = (await res.json().catch(() => null)) as { error?: { code?: string } } | null;
  return body?.error?.code === 'QUOTA_LIMITED' ? 'NO_CREDITS' : 'BUSY';
}
