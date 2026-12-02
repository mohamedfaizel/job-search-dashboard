import { describe, expect, it } from 'vitest';
import {
  evidenceConfidence,
  freshness,
  roleKindFromTitle,
  roleRank,
  roleRelevance,
} from './indicators';

describe('indicators', () => {
  it('ranks the ad contact first and Impressum people last', () => {
    expect(roleRelevance('JOB_AD')).toBe('HIGH');
    expect(roleRelevance('HIRING_LEAD')).toBe('HIGH');
    expect(roleRelevance('RECRUITER')).toBe('MEDIUM');
    expect(roleRelevance('HR')).toBe('MEDIUM');
    expect(roleRelevance('LEGAL')).toBe('LOW');
    expect(roleRank('RECRUITER')).toBeGreaterThan(roleRank('HR'));
    expect(roleRank('OTHER')).toBeGreaterThan(roleRank('LEGAL'));
  });

  it('reads the role from a title', () => {
    expect(roleKindFromTitle('Senior Recruiterin')).toBe('RECRUITER');
    expect(roleKindFromTitle('HR Business Partner')).toBe('HR');
    expect(roleKindFromTitle('Head of Engineering')).toBe('HIRING_LEAD');
    expect(roleKindFromTitle('Teamleiterin Entwicklung')).toBe('HIRING_LEAD');
    expect(roleKindFromTitle('Software Engineer')).toBe('OTHER');
    expect(roleKindFromTitle(null)).toBe('OTHER');
  });

  it('counts independent sites whose words were found', () => {
    const ad = { source: 'JOB_AD' as const, url: 'https://acme.de/jobs/1', quoteMatched: true };
    const team = {
      source: 'TEAM_PAGE' as const,
      url: 'https://www.acme.de/team',
      quoteMatched: true,
    };
    expect(evidenceConfidence([ad, team])).toBe('HIGH');
    expect(evidenceConfidence([ad, { ...ad, url: 'https://acme.de/jobs/2' }])).toBe('MEDIUM');
    expect(evidenceConfidence([{ ...ad, quoteMatched: false }])).toBe('LOW');
    expect(
      evidenceConfidence([{ source: 'USER_ADDED', url: 'https://x.de', quoteMatched: false }]),
    ).toBe('LOW');
  });

  it('tells the age of the newest proof', () => {
    const now = new Date('2026-12-02T00:00:00Z');
    expect(freshness(new Date('2026-11-30T00:00:00Z'), now)).toEqual({ days: 2, level: 'FRESH' });
    expect(freshness(new Date('2026-10-01T00:00:00Z'), now).level).toBe('AGING');
    expect(freshness(new Date('2026-01-01T00:00:00Z'), now).level).toBe('OLD');
  });
});

describe('roleKindFromTitle for company leaders', () => {
  it('does not take the CEO or Geschäftsführer as the hiring manager', () => {
    expect(roleKindFromTitle('CEO & Founder')).toBe('OTHER');
    expect(roleKindFromTitle('Geschäftsführerin')).toBe('OTHER');
    expect(roleKindFromTitle('Chief Technology Officer')).toBe('HIRING_LEAD');
    expect(roleKindFromTitle('CTO')).toBe('HIRING_LEAD');
  });
});
