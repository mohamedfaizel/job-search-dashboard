import { ServiceUnavailableException } from '@nestjs/common';
import { plainText } from '../arbeitsagentur/arbeitsagentur.mapper';
import { apiError } from '../common/api-error';
import { employmentTypeOf } from '../company-boards/board-feeds';
import type { BoardPosting } from '../company-boards/company-boards.types';

/** One page of Arbeitnow's open job board API: newest first, about 100 jobs. */
export interface ArbeitnowPage {
  data?: {
    slug?: string;
    company_name?: string;
    title?: string;
    description?: string;
    remote?: boolean;
    url?: string;
    tags?: string[];
    job_types?: string[];
    location?: string;
    /** Seconds since 1970. */
    created_at?: number;
  }[];
  links?: { next?: string | null };
}

/** Arbeitnow's jobs in the shape the career pages use, so the same filters apply. */
export function fromArbeitnow(page: ArbeitnowPage): BoardPosting[] {
  return (page.data ?? []).flatMap((job) => {
    if (!job.slug || !job.title || !job.url) return [];
    const location = job.location?.trim() || null;
    return [
      {
        id: job.slug,
        title: job.title,
        url: job.url,
        company: job.company_name?.trim() || null,
        location,
        remote: job.remote === true ? true : null,
        postedAt: typeof job.created_at === 'number' ? new Date(job.created_at * 1000) : null,
        employmentType: employmentTypeOf(job.job_types?.join(' ')),
        department: job.tags?.[0] ?? null,
        description: plainText(job.description),
        raw: { ...job, description: undefined },
      },
    ];
  });
}

const API = 'https://www.arbeitnow.com/api/job-board-api';

/** One page of the board, newest first (about 100 jobs). No key, no cost. */
export async function readArbeitnowPage(page: number): Promise<ArbeitnowPage> {
  const res = await fetch(`${API}?page=${page}`, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(30_000),
  }).catch(() => null);
  if (!res?.ok) {
    throw apiError(
      ServiceUnavailableException,
      'SOURCE_DOWN',
      `Arbeitnow isn't answering right now${res ? ` (${res.status})` : ''}. Try again in a few minutes.`,
      { source: 'Arbeitnow' },
    );
  }
  return (await res.json()) as ArbeitnowPage;
}
