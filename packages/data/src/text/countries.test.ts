import { afterEach, describe, expect, it, vi } from 'vitest';
import { allCountriesIn, countriesIn, countryName } from './countries';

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

describe('allCountriesIn', () => {
  it('lists every country A to Z in your language', () => {
    const en = allCountriesIn('en');
    expect(en.length).toBeGreaterThan(200);
    expect(en[0]).toEqual(['AF', 'Afghanistan']);
    expect(en.map(([, name]) => name)).toEqual(
      [...en.map(([, name]) => name)].sort((a, b) => a.localeCompare(b, 'en')),
    );
    // JobHunter's own English name wins over the world list's.
    expect(en).toContainEqual(['HK', 'Hong Kong SAR']);
    expect(allCountriesIn('de')).toContainEqual(['DE', 'Deutschland']);
  });
});
