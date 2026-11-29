import { plainText } from '../arbeitsagentur/arbeitsagentur.mapper';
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
