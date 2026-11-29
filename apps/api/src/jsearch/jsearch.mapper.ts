import type { Prisma } from '../generated/prisma/client';
import { JobSource, Workplace } from '../generated/prisma/enums';
import { detectLanguage } from '../insights/text';
import type { MappedJob } from '../jobhunter/jobhunter.mapper';
import { visaSponsorship } from '../jobs/visa';
import type { JSearchJob } from './jsearch.types';

/** Our id for a posting: prefixed, so it can never equal an id from another source. */
export const jsExternalId = (job: Pick<JSearchJob, 'job_id' | 'job_uid'>) =>
  `js:${job.job_uid || job.job_id}`;

/** A posting is only usable with an id, a title, an employer and a link to apply. */
export function isUsable(job: JSearchJob): job is JSearchJob & {
  job_title: string;
  employer_name: string;
  job_apply_link: string;
} {
  return Boolean(job.job_id && job.job_title && job.employer_name && job.job_apply_link);
}

function toWorkplace(job: JSearchJob): Workplace | null {
  switch (job.work_arrangement) {
    case 'remote':
      return Workplace.REMOTE;
    case 'hybrid':
      return Workplace.HYBRID;
    case 'onsite':
    case 'on_site':
      return Workplace.ONSITE;
  }
  return job.job_is_remote ? Workplace.REMOTE : null;
}

/** The employer's domain from their website, e.g. "zalando.de". */
function domainOf(website: string | null | undefined): string | null {
  if (!website) return null;
  try {
    return new URL(website).hostname.replace(/^www\./, '') || null;
  } catch {
    return null;
  }
}

/**
 * Converts one JSearch posting into the shape we store. Salary is left out: JSearch doesn't
 * say which currency it is in, and a wrong number is worse than none.
 */
export function mapJSearchJob(
  job: JSearchJob & { job_title: string; employer_name: string; job_apply_link: string },
  now = new Date(),
): MappedJob {
  const posted = job.job_posted_at_datetime_utc ? new Date(job.job_posted_at_datetime_utc) : now;
  const description = job.job_description?.trim() || null;
  const city = job.job_city?.trim() || null;
  return {
    company: {
      name: job.employer_name.trim(),
      domain: domainOf(job.employer_website),
      logoUrl: job.employer_logo ?? null,
    },
    job: {
      externalId: jsExternalId(job),
      source: JobSource.JSEARCH,
      title: job.job_title.trim(),
      url: job.job_apply_link,
      postedAt: Number.isNaN(posted.getTime()) ? now : posted,
      seniority: job.seniority_level ?? null,
      skills: (job.required_technologies ?? []).map((s) => s.trim()).filter(Boolean),
      city,
      location:
        job.job_location?.trim() || [city, job.job_state].filter(Boolean).join(', ') || null,
      countryCode: job.job_country?.trim().toUpperCase() || null,
      language: detectLanguage(description),
      // Where it was posted first, e.g. "LinkedIn": the jobs table shows "JSearch via LinkedIn".
      provider: job.job_publisher?.trim() || null,
      workplace: toWorkplace(job),
      visa: visaSponsorship(description),
      industry: job.industry ?? null,
      description,
      postingStatus: 'active',
      raw: job as unknown as Prisma.InputJsonValue,
    },
  };
}

/** JSearch's date filter from our "last N days". It only knows a few steps; we round up. */
export function datePosted(days: number): 'today' | '3days' | 'week' | 'month' | 'all' {
  if (days <= 1) return 'today';
  if (days <= 3) return '3days';
  if (days <= 7) return 'week';
  if (days <= 31) return 'month';
  return 'all';
}

/** JSearch's job types from ours. */
export function employmentTypes(types: string[] | undefined): string[] {
  const map: Record<string, string> = {
    'full-time': 'FULLTIME',
    'part-time': 'PARTTIME',
    contract: 'CONTRACTOR',
    internship: 'INTERN',
  };
  return [...new Set((types ?? []).map((t) => map[t]).filter((t): t is string => Boolean(t)))];
}

/**
 * The free-text search JSearch wants: titles and places in one line, e.g.
 * "frontend developer OR react developer in Berlin OR Hamburg".
 */
export function searchText(titles: string[], locations: string[] | undefined): string {
  const clean = (list: string[] | undefined) => (list ?? []).map((s) => s.trim()).filter(Boolean);
  const what = clean(titles).join(' OR ');
  const where = clean(locations).join(' OR ');
  return where ? `${what} in ${where}` : what;
}
