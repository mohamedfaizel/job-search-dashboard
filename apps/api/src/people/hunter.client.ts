import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EmailState } from '../generated/prisma/client';
import type { PageContact } from './company-pages';
import { roleKindFromTitle } from './indicators';
import { nameKey } from './name-key';

const DEFAULT_URL = 'https://api.hunter.io/v2';
/** Hunter's free plan returns at most 10 people per search; paid plans the same here. */
export const HUNTER_LIMIT = 10;
const MAX_TITLE = 80;

/** Why Hunter gave nothing: shown in "Where we looked" next to Hunter. */
export type HunterProblem =
  'KEY_INVALID' | 'NO_CREDITS' | 'RATE_LIMIT' | 'BAD_REQUEST' | 'NOT_ALLOWED' | 'UNREACHABLE';

export class HunterError extends Error {
  constructor(readonly problem: HunterProblem) {
    super(`Hunter: ${problem}`);
  }
}

/** One address in Hunter's Domain Search answer. Every field may be missing. */
export interface HunterEmail {
  value?: string | null;
  type?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  position?: string | null;
  sources?: { uri?: string | null; still_on_page?: boolean | null }[] | null;
  verification?: { date?: string | null; status?: string | null } | null;
}

interface DomainSearchAnswer {
  data?: { domain?: string | null; emails?: HunterEmail[] | null } | null;
}

/** A person Hunter returned, ready for the contact store. */
export interface HunterContact extends PageContact {
  url: string;
  quoteMatched: boolean;
  emailState: EmailState;
}

function webLink(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return /^https?:$/.test(url.protocol) ? url.toString() : null;
  } catch {
    return null;
  }
}

/** Hunter's checker in our words: valid, or risky (accept all / unknown). Else just "on a page". */
function emailStateOf(status: string | null | undefined): EmailState {
  if (status === 'valid') return 'PROVIDER_VALID';
  if (status === 'accept_all' || status === 'unknown') return 'PROVIDER_RISKY';
  return 'PUBLISHED';
}

/**
 * Turns Hunter's answer into contacts. Only real people with a full name and their own address
 * (never jobs@ or info@). The proof link is the first public page Hunter found the address on;
 * the quote is Hunter's own record, word for word, so we never claim more than it said. It counts
 * as matched only while Hunter says the address is still on that page.
 */
export function hunterContacts(emails: HunterEmail[] | null | undefined, domain: string) {
  const out: HunterContact[] = [];
  for (const email of emails ?? []) {
    const address = email.value?.trim().toLowerCase();
    const first = email.first_name?.trim();
    const last = email.last_name?.trim();
    if (!address || !first || !last || email.type === 'generic') continue;
    const name = `${first} ${last}`;
    const key = nameKey(name);
    if (key.split(' ').length < 2) continue;
    const position = email.position?.trim().slice(0, MAX_TITLE) || null;
    const sources = email.sources ?? [];
    const page = sources.map((s) => webLink(s.uri)).find(Boolean) ?? null;
    const status = email.verification?.status ?? null;
    out.push({
      name,
      nameKey: key,
      title: position,
      email: address,
      roleKind: roleKindFromTitle(position),
      url: page ?? `https://hunter.io/search/${encodeURIComponent(domain)}`,
      quote: [
        `Hunter.io: ${name}${position ? `, ${position}` : ''}, ${address}`,
        `found on ${sources.length} public ${sources.length === 1 ? 'page' : 'pages'}`,
        status ? `checker: ${status}` : null,
      ]
        .filter(Boolean)
        .join(' · '),
      quoteMatched: page !== null && sources.some((s) => s.still_on_page === true),
      emailState: emailStateOf(status),
    });
  }
  return out;
}

/**
 * Talks to Hunter.io with the user's own key (Settings > API keys). The key goes in a header, not
 * the address, so it never shows up in a log. Hunter counts a search only when it finds someone.
 */
@Injectable()
export class HunterClient {
  constructor(private readonly config: ConfigService) {}

  private base(): string {
    return (this.config.get<string>('HUNTER_API_URL') ?? DEFAULT_URL).replace(/\/+$/, '');
  }

  private async get(path: string, key: string): Promise<unknown> {
    const res = await fetch(`${this.base()}${path}`, {
      headers: { Accept: 'application/json', 'X-API-KEY': key },
      signal: AbortSignal.timeout(20_000),
    }).catch(() => {
      throw new HunterError('UNREACHABLE');
    });
    if (res.status === 401) throw new HunterError('KEY_INVALID');
    // Hunter's own meanings: 429 = the plan's searches are used up, 403 = too many calls in a
    // short time (wait a moment), 400 = it could not use the website or name we sent.
    if (res.status === 429) throw new HunterError('NO_CREDITS');
    if (res.status === 403) throw new HunterError('RATE_LIMIT');
    if (res.status === 400 || res.status === 422) throw new HunterError('BAD_REQUEST');
    if (res.status === 451) throw new HunterError('NOT_ALLOWED');
    if (!res.ok) throw new HunterError('UNREACHABLE');
    return res.json();
  }

  /**
   * People with a work email at this company: by its website when we know it, else by its name.
   * Only personal addresses with a full name, at most 10. A role is welcome but not required:
   * asking for both dropped most people at smaller companies.
   */
  async domainSearch(
    key: string,
    where: { domain: string } | { company: string },
  ): Promise<HunterContact[]> {
    const params = new URLSearchParams({
      ...where,
      type: 'personal',
      required_field: 'full_name',
      limit: String(HUNTER_LIMIT),
    });
    const answer = (await this.get(
      `/domain-search?${params.toString()}`,
      key,
    )) as DomainSearchAnswer;
    const domain = answer.data?.domain ?? ('domain' in where ? where.domain : where.company);
    return hunterContacts(answer.data?.emails, domain);
  }

  /** Checks a key without spending a search: Hunter's account page is free. */
  async check(key: string): Promise<void> {
    await this.get('/account', key);
  }
}
