import { describe, expect, it } from 'vitest';
import { AD_LANGUAGES, adLanguageName, profileLanguageCodes } from './adLanguages';

describe('ad languages', () => {
  it('lists English and German first', () => {
    expect(AD_LANGUAGES.slice(0, 2)).toEqual(['en', 'de']);
  });

  it('names a language in English or German', () => {
    expect(adLanguageName('de')).toBe('German');
    expect(adLanguageName('FR', 'de')).toBe('Französisch');
    expect(adLanguageName('ta')).toBe('TA');
  });

  it('reads the languages on your profile, in English or German', () => {
    expect(profileLanguageCodes(['German A2', 'English C1'])).toEqual(['en', 'de']);
    expect(profileLanguageCodes(['Deutsch (B1)', 'Französisch'])).toEqual(['de', 'fr']);
    expect(profileLanguageCodes(['Tamil native', ''])).toEqual([]);
  });
});
