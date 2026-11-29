import { describe, expect, it } from 'vitest';
import { usageOf } from '../api-keys/api-keys.service';
import { isQuotaMessage } from './jsearch.client';
import { datePosted, employmentTypes, isUsable, mapJSearchJob, searchText } from './jsearch.mapper';

const now = new Date('2026-11-29T10:00:00Z');

describe('JSearch helpers', () => {
  it('puts titles and places into one search line', () => {
    expect(searchText(['frontend', ' react '], ['Berlin', 'Hamburg'])).toBe(
      'frontend OR react in Berlin OR Hamburg',
    );
    expect(searchText(['frontend'], [])).toBe('frontend');
  });

  it('rounds "last N days" up to the steps JSearch knows', () => {
    expect([1, 2, 3, 7, 14, 31, 90].map(datePosted)).toEqual([
      'today',
      '3days',
      '3days',
      'week',
      'month',
      'month',
      'all',
    ]);
  });

  it('turns our job types into theirs', () => {
    expect(employmentTypes(['full-time', 'part-time', 'contract', 'internship', 'x'])).toEqual([
      'FULLTIME',
      'PARTTIME',
      'CONTRACTOR',
      'INTERN',
    ]);
    expect(employmentTypes(undefined)).toEqual([]);
  });

  it('tells "plan used up" from "slow down"', () => {
    expect(isQuotaMessage('You have exceeded the MONTHLY quota for Requests')).toBe(true);
    expect(isQuotaMessage('Too many requests')).toBe(false);
  });

  it('maps a posting with few fields', () => {
    const raw = {
      job_id: 'abc',
      job_title: ' Dev ',
      employer_name: 'Acme',
      job_apply_link: 'https://acme.de/jobs/1',
      employer_website: 'not a url',
      job_is_remote: true,
      job_posted_at_datetime_utc: 'nonsense',
      job_city: 'Köln',
      job_state: 'NRW',
    };
    expect(isUsable(raw)).toBe(true);
    expect(isUsable({ job_id: 'x' })).toBe(false);
    const mapped = mapJSearchJob(raw, now);
    expect(mapped.company).toEqual({ name: 'Acme', domain: null, logoUrl: null });
    expect(mapped.job).toMatchObject({
      externalId: 'js:abc',
      title: 'Dev',
      postedAt: now,
      workplace: 'REMOTE',
      location: 'Köln, NRW',
      provider: null,
      countryCode: null,
      skills: [],
    });
  });

  it('counts the month, and a new month starts again', () => {
    const row = { monthlyLimit: null, used: 200, usedMonth: '2026-11', blockedMonth: null };
    expect(usageOf(row, now)).toEqual({ used: 200, limit: 200, limitReached: true });
    expect(usageOf(row, new Date('2026-12-01T00:00:00Z'))).toEqual({
      used: 0,
      limit: 200,
      limitReached: false,
    });
    expect(usageOf({ ...row, used: 3, blockedMonth: '2026-11' }, now).limitReached).toBe(true);
  });
});
