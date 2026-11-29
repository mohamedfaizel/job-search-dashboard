import {
  BadRequestException,
  HttpException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { apiError } from '../common/api-error';
import type { JSearchQuery, JSearchResponse } from './jsearch.types';

const DEFAULT_URL = 'https://api.openwebninja.com/jsearch';

/**
 * Talks to JSearch with the caller's own key (Settings > API keys). Each call asks for one page
 * (up to 10 jobs), which is one request of the user's monthly plan. The key never leaves the server.
 */
@Injectable()
export class JSearchClient {
  constructor(private readonly config: ConfigService) {}

  async search(query: JSearchQuery, key: string): Promise<JSearchResponse> {
    const base = (this.config.get<string>('JSEARCH_API_URL') ?? DEFAULT_URL).replace(/\/+$/, '');
    const params = new URLSearchParams({
      query: query.query,
      num_pages: '1',
      country: query.country,
    });
    if (query.cursor) params.set('cursor', query.cursor);
    if (query.datePosted && query.datePosted !== 'all') params.set('date_posted', query.datePosted);
    if (query.remoteOnly) params.set('work_from_home', 'true');
    if (query.employmentTypes?.length)
      params.set('employment_types', query.employmentTypes.join(','));

    const res = await fetch(`${base}/search-v2?${params.toString()}`, {
      headers: { 'x-api-key': key, Accept: 'application/json' },
      signal: AbortSignal.timeout(30_000),
    }).catch(() => {
      throw sourceDown();
    });

    if (res.status === 401 || res.status === 403) {
      throw apiError(
        BadRequestException,
        'JSEARCH_KEY_REJECTED',
        `JSearch didn't accept your key (${res.status}). Check it in Settings › API keys.`,
      );
    }
    if (res.status === 429) {
      // The same status means "plan used up" and "slow down"; only the words tell them apart.
      const text = await res.text().catch(() => '');
      if (isQuotaMessage(text)) throw limitReached();
      throw apiError(
        ServiceUnavailableException,
        'JSEARCH_BUSY',
        'JSearch asked for a short pause. Try again in a minute.',
      );
    }
    if (!res.ok) throw sourceDown(res.status);
    return (await res.json()) as JSearchResponse;
  }
}

/** True when a 429 says the monthly plan is used up, not "too many at once". */
export function isQuotaMessage(text: string): boolean {
  return /quota|monthly|month|plan|limit of \d+|requests? (per|a) month/i.test(text);
}

export function limitReached() {
  return apiError(
    BadRequestException,
    'JSEARCH_LIMIT_REACHED',
    'Your JSearch monthly limit is used up. JSearch searches wait until next month.',
  );
}

function sourceDown(status?: number) {
  return apiError(
    ServiceUnavailableException,
    'SOURCE_DOWN',
    `JSearch isn't answering right now${status ? ` (${status})` : ''}. Try again in a few minutes.`,
    { source: 'JSearch' },
  );
}

/** The code of an `apiError`, e.g. "JSEARCH_LIMIT_REACHED". Undefined for any other error. */
export function apiCodeOf(error: unknown): string | undefined {
  if (!(error instanceof HttpException)) return undefined;
  const body = error.getResponse();
  return typeof body === 'object' && 'code' in body ? String(body.code) : undefined;
}
