import { describe, expect, it } from 'vitest';
import type { SalaryRange } from '../salary/salary';
import { offerNotesJob } from './offer-job';
import { cleanNotes, fixedOfferNotes, placeOffer } from './offer-text';

const range: SalaryRange = {
  currency: 'EUR',
  basis: 'TITLE',
  sampleSize: 8,
  estimatedCount: 0,
  low: 50_000,
  median: 60_000,
  high: 70_000,
  jobMin: null,
  jobMax: null,
  ask: 66_000,
  examples: [],
};
const empty: SalaryRange = { ...range, low: null, median: null, high: null, ask: null };

describe('offer helper text', () => {
  it('places an offer in the market range', () => {
    expect(placeOffer(45_000, range)).toBe('LOW');
    expect(placeOffer(55_000, range)).toBe('BELOW_MIDDLE');
    expect(placeOffer(65_000, range)).toBe('ABOVE_MIDDLE');
    expect(placeOffer(75_000, range)).toBe('HIGH');
    expect(placeOffer(null, range)).toBeNull();
    expect(placeOffer(50_000, empty)).toBeNull();
    expect(placeOffer(10, { low: null, median: 60_000, high: null })).toBe('BELOW_MIDDLE');
    expect(placeOffer(99_000, { low: null, median: 60_000, high: null })).toBe('ABOVE_MIDDLE');
  });

  it('writes fixed notes with the range and a number to ask for', () => {
    const notes = fixedOfferNotes(range, false);
    expect(notes).toContain('Market range: 50,000 EUR to 70,000 EUR, middle 60,000 EUR.');
    expect(notes).toContain('Ask for about 66,000 EUR.');
    expect(notes).toContain('- A learning budget');
    expect(notes).not.toContain('\n\n\n');
  });

  it('says so when there is no salary data, in German too', () => {
    expect(fixedOfferNotes(empty, false)).toContain('no salary data');
    expect(fixedOfferNotes(empty, false)).not.toContain('Ask for');
    const german = fixedOfferNotes(empty, true);
    expect(german).toContain('noch keine Gehaltsdaten');
    expect(fixedOfferNotes(range, true)).toContain('Frag nach etwa 66,000 EUR.');
  });

  it('keeps usable AI notes only', () => {
    expect(cleanNotes('short')).toBeNull();
    expect(cleanNotes(`  ${'x'.repeat(100)}  `)).toBe('x'.repeat(100));
    expect(cleanNotes('y'.repeat(13_000))?.length).toBe(12_000);
  });

  it('builds one job per user and job', () => {
    expect(offerNotesJob(2, 'j1')).toMatchObject({
      kind: 'offer-notes',
      userId: 2,
      payload: { jobId: 'j1' },
      dedupeKey: 'offer-notes:2:j1',
    });
  });
});
