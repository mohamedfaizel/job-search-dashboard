import type { Prisma } from '../generated/prisma/client';
import { JobSource, Workplace } from '../generated/prisma/enums';
import { detectLanguage } from '../insights/text';
import type { MappedJob } from '../jobhunter/jobhunter.mapper';
import { visaSponsorship } from '../jobs/visa';
import { EUR_TO_USD } from '../salary/salary';
import type { TheJobsApiCountry, TheJobsApiJob, TheJobsApiSalary } from './thejobsapi.types';
import { THEJOBSAPI_COUNTRIES } from './thejobsapi.types';

/** A job The Jobs API can give us: with a title, an employer and a link. */
export type UsableJob = TheJobsApiJob & { title: string; organization: string; url: string };

/**
 * Our id for a job: prefixed, so it never equals another source's id. A job in two countries
 * comes once in each, with a different id, so both are kept.
 */
export const tjExternalId = (job: Pick<TheJobsApiJob, 'id'>) => `tj:${job.id}`;

/** A job is only usable with an id, a title, an employer and a link. */
export function isUsable(job: TheJobsApiJob): job is UsableJob {
  return Boolean(job.id && job.title && job.organization && job.url);
}

/** The Jobs API's code for one of our country codes ("UK" is "GB" there). Null if it has none. */
export function theJobsApiCountry(code: string): TheJobsApiCountry | null {
  const upper = code.trim().toUpperCase();
  const fixed = upper === 'UK' ? 'GB' : upper;
  return (THEJOBSAPI_COUNTRIES as readonly string[]).includes(fixed)
    ? (fixed as TheJobsApiCountry)
    : null;
}

/** The countries a search asks The Jobs API for: the ones it has, or all five when none is picked. */
export function searchCountries(codes: readonly string[] | undefined): TheJobsApiCountry[] {
  const picked = (codes ?? []).filter((code) => code.trim());
  if (picked.length === 0) return [...THEJOBSAPI_COUNTRIES];
  const found = picked
    .map(theJobsApiCountry)
    .filter((code): code is TheJobsApiCountry => code !== null);
  return [...new Set(found)];
}

/**
 * The title search: one title as plain words (any order), several as phrases joined with OR,
 * e.g. `"data engineer" OR "data analyst"`.
 */
export function titleQuery(titles: readonly string[]): string {
  const clean = titles.map((title) => title.replaceAll('"', '').trim()).filter(Boolean);
  if (clean.length === 1) return clean[0] ?? '';
  return clean.map((title) => `"${title}"`).join(' OR ');
}

/** The Jobs API's "first collected within" window from our "last N days"; we round up. */
export function windowOf(days: number): string {
  if (days <= 1) return '24h';
  if (days <= 7) return '7d';
  if (days <= 30) return '30d';
  return '6m';
}

/** The Jobs API's job types from ours. */
export function employmentTypes(types: readonly string[] | undefined): string[] {
  const map: Record<string, string> = {
    'full-time': 'FULL_TIME',
    'part-time': 'PART_TIME',
    contract: 'CONTRACTOR',
    internship: 'INTERN',
  };
  return [...new Set((types ?? []).map((t) => map[t]).filter((t): t is string => Boolean(t)))];
}

const PER_YEAR: Record<string, number> = { YEAR: 1, MONTH: 12 };

/**
 * A yearly salary in US dollars, as we store it. Only pay in dollars or euros, by the year or
 * month: other currencies and hourly pay are left out, since a wrong number is worse than none.
 */
export function yearlyUsd(salary: TheJobsApiSalary | null | undefined): {
  min: number | null;
  max: number | null;
} {
  const none = { min: null, max: null };
  const currency = salary?.currency?.toUpperCase();
  const amount = salary?.value;
  const times = PER_YEAR[amount?.unitText?.toUpperCase() ?? ''];
  if (!amount || !times || (currency !== 'USD' && currency !== 'EUR')) return none;
  const rate = currency === 'EUR' ? EUR_TO_USD : 1;
  const convert = (value: number | null | undefined) =>
    typeof value === 'number' && value > 0 ? Math.round(value * times * rate) : null;
  const min = convert(amount.minValue ?? amount.value);
  const max = convert(amount.maxValue ?? amount.value);
  return { min, max };
}

function toWorkplace(job: TheJobsApiJob): Workplace | null {
  switch (job.work_arrangement) {
    case 'remote':
      return Workplace.REMOTE;
    case 'hybrid':
      return Workplace.HYBRID;
    case 'onsite':
      return Workplace.ONSITE;
  }
  return job.location_type === 'TELECOMMUTE' ? Workplace.REMOTE : null;
}

/** The employer's domain, e.g. "zalando.de", from its verified website. */
function domainOf(job: TheJobsApiJob): string | null {
  if (job.domain_derived) return job.domain_derived;
  if (!job.organization_url) return null;
  try {
    return new URL(job.organization_url).hostname.replace(/^www\./, '') || null;
  } catch {
    return null;
  }
}

/** Converts one job from The Jobs API into the shape we store. */
export function mapTheJobsApiJob(job: UsableJob, now = new Date()): MappedJob {
  const posted = job.date_posted ? new Date(job.date_posted) : now;
  const description = job.description_text?.trim() || null;
  const salary = yearlyUsd(job.salary);
  return {
    company: {
      name: job.organization.trim(),
      domain: domainOf(job),
      logoUrl: job.organization_logo ?? null,
    },
    job: {
      externalId: tjExternalId(job),
      source: JobSource.THEJOBSAPI,
      title: job.title.trim(),
      // The original posting: The Jobs API's terms ask to keep this link.
      url: job.url,
      postedAt: Number.isNaN(posted.getTime()) ? now : posted,
      skills: [],
      city: job.cities_derived?.[0]?.trim() || null,
      location: job.locations_derived?.[0]?.trim() || null,
      countryCode: job.country?.trim().toUpperCase() || null,
      language: detectLanguage(description),
      ...(salary.min !== null || salary.max !== null
        ? { salaryMinUsd: salary.min, salaryMaxUsd: salary.max, salaryEstimated: false }
        : {}),
      // The hiring system, e.g. "workday": the jobs table shows "The Jobs API via workday".
      provider: job.source?.trim() || null,
      workplace: toWorkplace(job),
      visa: visaSponsorship(description),
      description,
      postingStatus: 'active',
      raw: job as unknown as Prisma.InputJsonValue,
    },
  };
}
