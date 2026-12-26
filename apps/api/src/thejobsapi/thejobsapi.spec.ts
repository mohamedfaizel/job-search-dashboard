import { describe, expect, it } from 'vitest';
import { keeps, readCursors } from './thejobsapi-sync.service';
import { usageOf } from './thejobsapi.client';
import {
  employmentTypes,
  isUsable,
  mapTheJobsApiJob,
  searchCountries,
  theJobsApiCountry,
  titleQuery,
  windowOf,
  yearlyUsd,
  type UsableJob,
} from './thejobsapi.mapper';

const job = (over: Partial<UsableJob> = {}): UsableJob => ({
  id: 7,
  title: 'Data Engineer',
  organization: 'Acme Inc.',
  url: 'https://boards.greenhouse.io/acme/jobs/7',
  ...over,
});

describe('The Jobs API search words', () => {
  it('knows its five countries, with "UK" as "GB"', () => {
    expect(theJobsApiCountry(' uk ')).toBe('GB');
    expect(theJobsApiCountry('de')).toBe('DE');
    expect(theJobsApiCountry('BH')).toBeNull();
    expect(searchCountries(undefined)).toEqual(['US', 'CA', 'GB', 'AU', 'DE']);
    expect(searchCountries(['', 'BH', 'UK', 'GB', 'DE'])).toEqual(['GB', 'DE']);
  });

  it('searches one title as words and several as phrases', () => {
    expect(titleQuery(['  Data Engineer '])).toBe('Data Engineer');
    expect(titleQuery(['Data "Engineer"', 'BI Analyst', ' '])).toBe(
      '"Data Engineer" OR "BI Analyst"',
    );
  });

  it('rounds "posted in the last days" up to its windows, and maps job types', () => {
    expect([1, 3, 7, 14, 30, 90].map(windowOf)).toEqual(['24h', '7d', '7d', '30d', '30d', '6m']);
    expect(employmentTypes(['full-time', 'part-time', 'contract', 'internship', 'odd'])).toEqual([
      'FULL_TIME',
      'PART_TIME',
      'CONTRACTOR',
      'INTERN',
    ]);
    expect(employmentTypes(undefined)).toEqual([]);
  });
});

describe('The Jobs API answers', () => {
  it('turns yearly or monthly dollars and euros into yearly dollars, and leaves the rest out', () => {
    expect(yearlyUsd({ currency: 'usd', value: { minValue: 100000, unitText: 'YEAR' } })).toEqual({
      min: 100000,
      max: null,
    });
    expect(yearlyUsd({ currency: 'EUR', value: { value: 5000, unitText: 'MONTH' } })).toEqual({
      min: Math.round(5000 * 12 * 1.08),
      max: Math.round(5000 * 12 * 1.08),
    });
    expect(yearlyUsd({ currency: 'USD', value: { maxValue: 90000, unitText: 'YEAR' } })).toEqual({
      min: null,
      max: 90000,
    });
    const none = { min: null, max: null };
    expect(yearlyUsd({ currency: 'GBP', value: { value: 50000, unitText: 'YEAR' } })).toEqual(none);
    expect(yearlyUsd({ currency: 'USD', value: { value: 40, unitText: 'HOUR' } })).toEqual(none);
    expect(yearlyUsd({ currency: 'USD', value: null })).toEqual(none);
    expect(yearlyUsd(null)).toEqual(none);
  });

  it('reads what is left of the plan from the headers', () => {
    expect(
      usageOf(new Headers({ 'x-jobs-remaining': '120.7', 'x-requests-remaining': '-3' })),
    ).toEqual({ jobsLeft: 120, requestsLeft: 0 });
    expect(usageOf(new Headers({ 'x-jobs-remaining': ' ', 'x-requests-remaining': 'x' }))).toEqual({
      jobsLeft: null,
      requestsLeft: null,
    });
  });

  it('only uses jobs with an id, a title, an employer and a link', () => {
    expect(isUsable(job())).toBe(true);
    expect(isUsable({ ...job(), url: null })).toBe(false);
  });

  it('maps a job, with where it works from and the employer’s domain', () => {
    const now = new Date('2026-12-26T00:00:00Z');
    const remote = mapTheJobsApiJob(
      job({ location_type: 'TELECOMMUTE', organization_url: 'https://www.acme.com/about' }),
      now,
    );
    expect(remote.company).toEqual({ name: 'Acme Inc.', domain: 'acme.com', logoUrl: null });
    expect(remote.job).toMatchObject({
      externalId: 'tj:7',
      workplace: 'REMOTE',
      postedAt: now,
      city: null,
      provider: null,
      description: null,
    });
    expect(remote.job).not.toHaveProperty('salaryMinUsd');

    const hybrid = mapTheJobsApiJob(
      job({ work_arrangement: 'hybrid', domain_derived: 'acme.io', date_posted: 'not a date' }),
      now,
    );
    expect(hybrid.company.domain).toBe('acme.io');
    expect(hybrid.job).toMatchObject({ workplace: 'HYBRID', postedAt: now });
    expect(mapTheJobsApiJob(job({ work_arrangement: 'onsite' })).job.workplace).toBe('ONSITE');
    expect(mapTheJobsApiJob(job({ organization_url: 'not a url' })).company.domain).toBeNull();
    expect(mapTheJobsApiJob(job()).job.workplace).toBeNull();
  });

  it('reads the cursors of an earlier run, and nothing from a broken one', () => {
    expect(readCursors('{"DE":"abc"}')).toEqual({ DE: 'abc' });
    expect(readCursors('not json')).toEqual({});
    expect(readCursors('3')).toEqual({});
    expect(readCursors(null)).toEqual({});
  });

  it('keeps a job without a date or pay through the filters', () => {
    const input = { maxAgeDays: 3, minSalaryEur: 50000, excludeTitles: [] } as never;
    expect(keeps(job(), input, new Date())).toBe(true);
  });
});
