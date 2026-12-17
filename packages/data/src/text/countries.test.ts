import { afterEach, describe, expect, it, vi } from 'vitest';
import { countriesIn, countryName } from './countries';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('countryName', () => {
  it('keeps the English names and asks the engine for other languages', () => {
    expect(countryName('de')).toBe('Germany');
    expect(countryName('DE', 'de')).toBe('Deutschland');
    expect(countriesIn('en')[0]).toEqual(['US', 'United States']);
  });

  it('falls back to the English name where the engine has no DisplayNames (the phone)', () => {
    vi.stubGlobal('Intl', { ...Intl, DisplayNames: undefined });
    expect(countryName('DE', 'de')).toBe('Germany');
    expect(countryName('XX', 'de')).toBe('XX');
  });
});
