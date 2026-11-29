import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { apiError } from '../common/api-error';
import type { AdzunaPage } from './adzuna';
import { splitAdzunaKey } from './adzuna';

const DEFAULT_URL = 'https://api.adzuna.com/v1/api/jobs';

export interface AdzunaQuery {
  country: string;
  title: string;
  where?: string | null;
  maxDaysOld?: number;
  /** One of Adzuna's flags: full_time, part_time, contract or permanent. */
  only?: string | null;
  perPage?: number;
}

/**
 * Talks to Adzuna with the caller's own App ID and key (Settings > API keys). Each call is one
 * of the calls Adzuna's plan allows. The key never leaves the server.
 */
@Injectable()
export class AdzunaClient {
  constructor(private readonly config: ConfigService) {}

  async search(query: AdzunaQuery, secret: string): Promise<AdzunaPage> {
    const key = splitAdzunaKey(secret);
    if (!key) throw rejected('the App ID or key is missing');
    const base = (this.config.get<string>('ADZUNA_API_URL') ?? DEFAULT_URL).replace(/\/+$/, '');
    const params = new URLSearchParams({
      app_id: key.appId,
      app_key: key.appKey,
      results_per_page: String(query.perPage ?? 50),
      what_phrase: query.title,
      sort_by: 'date',
      'content-type': 'application/json',
    });
    if (query.where) params.set('where', query.where);
    if (query.maxDaysOld) params.set('max_days_old', String(query.maxDaysOld));
    if (query.only) params.set(query.only, '1');

    const res = await fetch(
      `${base}/${encodeURIComponent(query.country)}/search/1?${params.toString()}`,
      { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(30_000) },
    ).catch(() => {
      throw sourceDown();
    });
    if (res.status === 401 || res.status === 403) throw rejected(String(res.status));
    if (res.status === 429) {
      throw apiError(
        ServiceUnavailableException,
        'ADZUNA_BUSY',
        'Adzuna says you made too many calls for now. Try again later.',
      );
    }
    if (!res.ok) throw sourceDown(res.status);
    return (await res.json()) as AdzunaPage;
  }
}

function rejected(why: string) {
  return apiError(
    BadRequestException,
    'ADZUNA_KEY_REJECTED',
    `Adzuna didn't accept your App ID and key (${why}). Check them in Settings › API keys.`,
  );
}

function sourceDown(status?: number) {
  return apiError(
    ServiceUnavailableException,
    'SOURCE_DOWN',
    `Adzuna isn't answering right now${status ? ` (${status})` : ''}. Try again in a few minutes.`,
    { source: 'Adzuna' },
  );
}
