import { describe, expect, it } from 'vitest';
import { JobSource } from '../generated/prisma/enums';
import type { MappedJob } from '../jobhunter/jobhunter.mapper';
import {
  boardOf,
  mayBeTwins,
  sameCity,
  sameCityName,
  sameCompany,
  sameJobTitle,
  sameUrl,
  tooOld,
  twinKey,
  twinsInBatch,
} from './twins';

const posting = (
  id: string,
  overrides: Partial<MappedJob['job']> = {},
  company = 'Zalando SE',
): MappedJob => ({
  company: { name: company, domain: null, logoUrl: null },
  job: {
    externalId: id,
    source: JobSource.JOBHUNTER,
    title: 'Frontend Developer (m/w/d)',
    city: 'Berlin',
    postedAt: new Date('2026-12-28T10:00:00Z'),
    url: `https://jobs.example.com/${id}`,
    ...overrides,
  },
});

describe('sameJobTitle', () => {
  it('drops the gender note and punctuation', () => {
    expect(sameJobTitle('Backend-Entwickler (m/w/d)')).toBe('backend entwickler');
    expect(sameJobTitle('Dev (all genders)')).toBe('dev');
  });
});

describe('sameCompany', () => {
  it('drops legal forms at the end and accents', () => {
    expect(sameCompany('Zalando SE')).toBe('zalando');
    expect(sameCompany('zalando')).toBe('zalando');
    expect(sameCompany('Müller GmbH & Co. KG')).toBe('muller');
    expect(sameCompany('Acme, Inc.')).toBe('acme');
  });

  it('keeps a name that is only a legal-form word', () => {
    expect(sameCompany('AS')).toBe('as');
  });
});

describe('sameCityName and sameCity', () => {
  it('reads the city before the comma, without accents, in one language', () => {
    expect(sameCityName('Berlin, Germany')).toBe('berlin');
    expect(sameCityName('Munich')).toBe('munchen');
    expect(sameCityName('München, Bayern')).toBe('munchen');
    expect(sameCityName('Frankfurt am Main')).toBe('frankfurt');
  });

  it('matches when one side names no city', () => {
    expect(sameCity('Berlin', null)).toBe(true);
    expect(sameCity(undefined, 'Berlin')).toBe(true);
    expect(sameCity(' ', 'Berlin')).toBe(true);
    expect(sameCity('Köln', 'Cologne, DE')).toBe(true);
    expect(sameCity('Berlin', 'Hamburg')).toBe(false);
  });
});

describe('twinKey, boardOf and mayBeTwins', () => {
  it('builds one key for the same company and title', () => {
    expect(twinKey('Zalando SE', 'Dev (m/w/d)')).toBe(twinKey('zalando', 'dev'));
  });

  it('names the board by provider, else by source', () => {
    expect(boardOf({ provider: 'LinkedIn', source: 'JSEARCH' })).toBe('linkedin');
    expect(boardOf({ provider: null, source: 'ADZUNA' })).toBe('adzuna');
    expect(boardOf({ source: 'ARBEITNOW' })).toBe('arbeitnow');
  });

  it('lets an aggregator twin itself, but not a company page', () => {
    expect(mayBeTwins({ source: 'JOBHUNTER' }, { source: 'JOBHUNTER' })).toBe(true);
    expect(mayBeTwins({ source: 'THEJOBSAPI' }, { source: 'THEJOBSAPI' })).toBe(true);
    expect(mayBeTwins({ source: 'COMPANY_BOARD' }, { source: 'COMPANY_BOARD' })).toBe(false);
    expect(mayBeTwins({ source: 'ADZUNA' }, { source: 'ARBEITNOW' })).toBe(true);
  });
});

describe('sameUrl', () => {
  it('ignores scheme, www, end slash and utm tracking', () => {
    expect(sameUrl('https://www.Example.com/job/1/?utm_source=x')).toBe('example.com/job/1');
    expect(sameUrl('http://example.com/job/1')).toBe('example.com/job/1');
    expect(sameUrl('')).toBeNull();
    expect(sameUrl(null)).toBeNull();
  });
});

describe('tooOld', () => {
  const now = new Date('2026-12-29T12:00:00Z');

  it('is true only past the days', () => {
    expect(tooOld({ postedAt: new Date('2026-12-27T12:00:00Z') }, 3, now)).toBe(false);
    expect(tooOld({ postedAt: new Date('2026-12-20T12:00:00Z') }, 3, now)).toBe(true);
    expect(tooOld({ postedAt: '2025-12-29T12:00:00Z' }, 30, now)).toBe(true);
  });

  it('lets a posting with no readable date pass', () => {
    expect(tooOld({ postedAt: 'not a date' }, 3, now)).toBe(false);
    expect(tooOld({}, 3, now)).toBe(false);
  });
});

describe('twinsInBatch', () => {
  it('keeps one of two aggregator reposts and counts the other', () => {
    const { kept, dropped, boards } = twinsInBatch([
      posting('jh:1'),
      posting('jh:2', {}, 'zalando'),
    ]);
    expect(kept.map((m) => m.job.externalId)).toEqual(['jh:1']);
    expect(dropped).toBe(1);
    expect(boards.size).toBe(0);
  });

  it('notes the other board when two boards give the same job', () => {
    const { kept, boards } = twinsInBatch([
      posting('jh:1', { provider: 'indeed' }),
      posting('tj:1', { source: JobSource.THEJOBSAPI, provider: 'stepstone' }),
      posting('tj:2', { source: JobSource.THEJOBSAPI, provider: 'stepstone' }),
    ]);
    expect(kept).toHaveLength(1);
    expect(boards.get('jh:1')).toEqual(['stepstone']);
  });

  it('matches the same link even with another title', () => {
    const { kept } = twinsInBatch([
      posting('a', { url: 'https://x.com/1' }),
      posting('b', { title: 'Other', url: 'https://www.x.com/1/' }),
    ]);
    expect(kept).toHaveLength(1);
  });

  it('keeps two openings on one company page and jobs in two cities', () => {
    const board = { source: JobSource.COMPANY_BOARD };
    expect(twinsInBatch([posting('c:1', board), posting('c:2', board)]).kept).toHaveLength(2);
    expect(twinsInBatch([posting('jh:1'), posting('jh:2', { city: 'Hamburg' })]).kept).toHaveLength(
      2,
    );
  });

  it('reads the same id twice as one posting, not a twin', () => {
    const { kept, dropped } = twinsInBatch([posting('jh:1'), posting('jh:1')]);
    expect(kept).toHaveLength(1);
    expect(dropped).toBe(0);
  });

  it('works with postings that have no link', () => {
    const { kept } = twinsInBatch([
      posting('a', { url: null }),
      posting('b', { url: null, title: 'Backend' }),
    ]);
    expect(kept).toHaveLength(2);
  });
});
