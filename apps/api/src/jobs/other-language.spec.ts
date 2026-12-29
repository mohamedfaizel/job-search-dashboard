import { describe, expect, it } from 'vitest';
import { otherLanguage } from './jobs.service';

describe('otherLanguage', () => {
  it('keeps every posting when the search names no language', () => {
    expect(otherLanguage('fr', [])).toBe(false);
    expect(otherLanguage('fr', undefined)).toBe(false);
  });

  it('keeps a posting whose language we could not tell', () => {
    expect(otherLanguage(null, ['en'])).toBe(false);
  });

  it('drops a posting in another language, whatever the case', () => {
    expect(otherLanguage('DE', ['en', 'de'])).toBe(false);
    expect(otherLanguage('fr', ['EN'])).toBe(true);
  });
});
