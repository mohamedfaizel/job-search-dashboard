import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { apiError } from '../common/api-error';
import type { TheJobsApiPage, TheJobsApiQuery, TheJobsApiUsage } from './thejobsapi.types';

const DEFAULT_URL = 'https://api.thejobsapi.com';

/** A search answer, with what is left of the plan. */
export interface TheJobsApiAnswer<T> {
  body: T;
  usage: TheJobsApiUsage;
}

/** Thrown when The Jobs API doesn't know the city: the search then tries the whole country. */
export class UnknownPlaceError extends Error {}

/**
 * Talks to The Jobs API with the caller's own key (Settings > API keys). Each call is one request
 * of the user's monthly plan, and each job it returns counts as one job. The key never leaves the
 * server.
 */
@Injectable()
export class TheJobsApiClient {
  constructor(private readonly config: ConfigService) {}

  /** One page of jobs in one country. */
  async search(query: TheJobsApiQuery, key: string): Promise<TheJobsApiAnswer<TheJobsApiPage>> {
    const params = new URLSearchParams({
      country: query.country,
      title: query.title,
      limit: String(query.limit),
      description: 'text',
    });
    if (query.city) params.set('city', query.city);
    if (query.remote) params.set('remote', 'true');
    if (query.employmentTypes?.length)
      params.set('employment_type', query.employmentTypes.join(','));
    if (query.skills?.length) params.set('skill', query.skills.join(','));
    if (query.window) params.set('window', query.window);
    if (query.cursor) params.set('cursor', query.cursor);
    return this.get<TheJobsApiPage>('/v1/jobs', params, key, Boolean(query.city));
  }

  /** Counts jobs without returning any: 1 request, no jobs. Used to check a key. */
  async check(key: string): Promise<TheJobsApiUsage> {
    const params = new URLSearchParams({ time_frame: '24h', country: 'DE', title: 'developer' });
    return (await this.get<unknown>('/v1/active-ats-count', params, key, false)).usage;
  }

  private async get<T>(
    path: string,
    params: URLSearchParams,
    key: string,
    withCity: boolean,
  ): Promise<TheJobsApiAnswer<T>> {
    const base = (this.config.get<string>('THEJOBSAPI_API_URL') ?? DEFAULT_URL).replace(/\/+$/, '');
    const res = await fetch(`${base}${path}?${params.toString()}`, {
      headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(30_000),
    }).catch(() => {
      throw sourceDown();
    });

    if (res.status === 401) {
      throw apiError(
        BadRequestException,
        'THEJOBSAPI_KEY_REJECTED',
        "The Jobs API didn't accept your key. Check it in Settings › API keys.",
      );
    }
    if (res.status === 403) {
      // An unlimited plan covers only the countries you picked there.
      throw apiError(
        BadRequestException,
        'THEJOBSAPI_COUNTRY_NOT_IN_PLAN',
        "Your The Jobs API plan doesn't include this country.",
      );
    }
    if (res.status === 429) {
      // "Plan used up" and "slow down" share the status; a used-up plan has no jobs or requests left.
      const usage = usageOf(res.headers);
      if (usage.jobsLeft === 0 || usage.requestsLeft === 0) throw limitReached();
      throw busy();
    }
    if (res.status === 400 && withCity) throw new UnknownPlaceError();
    if (res.status === 503 || res.status === 504) throw busy();
    if (!res.ok) throw sourceDown(res.status);
    return { body: (await res.json()) as T, usage: usageOf(res.headers) };
  }
}

/** What is left this month, from the x-jobs-remaining and x-requests-remaining headers. */
export function usageOf(headers: Headers): TheJobsApiUsage {
  const read = (name: string) => {
    const value = headers.get(name);
    if (value === null || value.trim() === '') return null;
    const number = Number(value);
    return Number.isFinite(number) ? Math.max(0, Math.floor(number)) : null;
  };
  return { jobsLeft: read('x-jobs-remaining'), requestsLeft: read('x-requests-remaining') };
}

export function limitReached() {
  return apiError(
    BadRequestException,
    'THEJOBSAPI_LIMIT_REACHED',
    'Your The Jobs API plan is used up for this month. Its searches wait until next month.',
  );
}

function busy() {
  return apiError(
    ServiceUnavailableException,
    'THEJOBSAPI_BUSY',
    'The Jobs API asked for a short pause. Try again in a minute.',
  );
}

function sourceDown(status?: number) {
  return apiError(
    ServiceUnavailableException,
    'SOURCE_DOWN',
    `The Jobs API isn't answering right now${status ? ` (${status})` : ''}. Try again in a few minutes.`,
    { source: 'The Jobs API' },
  );
}
