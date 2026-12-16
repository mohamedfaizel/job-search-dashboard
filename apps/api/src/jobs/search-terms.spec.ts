import { describe, expect, it } from 'vitest';
import { searchTerms } from './jobs.service';

describe('searchTerms', () => {
  it('splits a search at commas and drops empty parts', () => {
    expect(searchTerms(' frontend, react ,, webentwickler ')).toEqual([
      'frontend',
      'react',
      'webentwickler',
    ]);
  });

  it('gives nothing for no search', () => {
    expect(searchTerms(undefined)).toEqual([]);
    expect(searchTerms(' , ')).toEqual([]);
  });
});
