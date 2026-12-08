import { describe, expect, it } from 'vitest';
import {
  cleanNeverWords,
  excludedFor,
  companyMatches,
  germanLevelOf,
  needsMoreGerman,
  placeMatches,
  slugGuesses,
  titleMatches,
} from './alert-match';

describe('alert job matching', () => {
  it('matches company names without legal forms', () => {
    expect(companyMatches('Zalando SE', 'zalando')).toBe(true);
    expect(companyMatches('Delivery Hero', 'Delivery Hero SE')).toBe(true);
    expect(companyMatches('Zalando', 'Zalando Payments GmbH')).toBe(true);
    expect(companyMatches('Acme', 'Acmeco')).toBe(false);
    expect(companyMatches('GmbH', 'AG')).toBe(false);
  });

  it('matches titles, and cut titles by their start', () => {
    expect(titleMatches('Backend Developer (m/w/d)', false, 'Backend Developer')).toBe(true);
    expect(
      titleMatches(
        'Senior Softwareentwickler Java',
        true,
        'Senior Softwareentwickler Java Backend',
      ),
    ).toBe(true);
    expect(
      titleMatches(
        'Senior Softwareentwickler Java',
        false,
        'Senior Softwareentwickler Java Backend',
      ),
    ).toBe(false);
    expect(titleMatches('Dev', true, 'Developer')).toBe(false);
  });

  it('matches the place when both say one', () => {
    expect(placeMatches('Berlin', 'Berlin, Germany')).toBe(true);
    expect(placeMatches(null, 'Munich')).toBe(true);
    expect(placeMatches('Berlin', 'Munich')).toBe(false);
  });

  it('guesses career page names', () => {
    expect(slugGuesses('Delivery Hero SE')).toEqual(['deliveryhero', 'delivery-hero']);
    expect(slugGuesses('GmbH')).toEqual([]);
  });

  it('compares German levels', () => {
    expect(germanLevelOf(['English C1', 'German A2'])).toBe('A2');
    expect(germanLevelOf(['Deutsch (Muttersprache)'])).toBe('C2');
    expect(germanLevelOf(['English'])).toBeNull();
    expect(needsMoreGerman('B2', 'A2')).toBe(true);
    expect(needsMoreGerman('A2', 'A2')).toBe(false);
    expect(needsMoreGerman(null, 'A2')).toBe(false);
    expect(needsMoreGerman('C1', null)).toBe(false);
  });

  it('adds your never words to every search, cleaned up', () => {
    const searches = [{ id: 1, titles: ['developer'], excludeTitles: ['Senior'] }];
    expect(excludedFor('Developer: Acme', searches, [' Werkstudent', 'senior'])).toEqual([
      'werkstudent',
      'senior',
    ]);
    expect(excludedFor(null, [], ['Praktikum'])).toEqual(['praktikum']);
    expect(cleanNeverWords([' A ', 'a', '', 'B'])).toEqual(['a', 'b']);
  });
});
