import { describe, expect, it } from 'vitest';
import { nameKey } from './name-key';
import { quoteFound, quoteHash } from './quote';

describe('nameKey', () => {
  it('folds honorifics, umlauts, ß and accents', () => {
    expect(nameKey('Frau Dr. Anna Müller')).toBe('anna mueller');
    expect(nameKey('Herr Prof. Jörg Weiß')).toBe('joerg weiss');
    expect(nameKey('José García')).toBe('jose garcia');
    expect(nameKey('Anna-Lena  Mueller')).toBe('anna lena mueller');
  });
});

describe('quotes', () => {
  it('finds a quote whatever the spacing or case', () => {
    expect(quoteFound('Kontakt:\nAnna  Schmidt', 'x kontakt: anna schmidt y')).toBe(true);
    expect(quoteFound('Anna Schmid', 'Kontakt: Anna Schmitt')).toBe(false);
    expect(quoteFound('  ', 'anything')).toBe(false);
  });

  it('gives the same hash for the same words', () => {
    expect(quoteHash('Kontakt:  Anna')).toBe(quoteHash('kontakt: anna'));
    expect(quoteHash('a')).not.toBe(quoteHash('b'));
  });
});
