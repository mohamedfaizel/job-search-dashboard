import { describe, expect, it } from 'vitest';
import { JobsResolver } from './jobs.resolver';
import type { Job } from './models/job.model';

const resolver = new JobsResolver(null as never);
const job = (description: string | null, language: string | null) =>
  ({ description, language }) as Job;

describe('germanLevel on a job', () => {
  it('names the level the ad asks for', () => {
    expect(resolver.germanLevel(job('You speak German (C1) and English.', 'en'))).toBe('C1');
  });

  it('marks a level guessed from words like fließend', () => {
    expect(
      resolver.germanLevel(job('Sie sprechen fließend Deutsch und gutes Englisch.', 'de')),
    ).toBe('~C1');
  });

  it('is null when the ad asks for no level, or has no text', () => {
    expect(resolver.germanLevel(job('Great team, English only.', 'en'))).toBeNull();
    expect(resolver.germanLevel(job(null, null))).toBeNull();
  });
});
