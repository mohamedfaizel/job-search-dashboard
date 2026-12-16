import { describe, expect, it } from 'vitest';
import { addChips, chipsOf, removeChip, searchOf } from './searchChips';

describe('search chips', () => {
  it('reads chips from a search text', () => {
    expect(chipsOf(' frontend, React ,, react, webentwickler ')).toEqual([
      'frontend',
      'React',
      'webentwickler',
    ]);
    expect(chipsOf(undefined)).toEqual([]);
  });

  it('writes chips back as one search text', () => {
    expect(searchOf(['frontend', ' react ', ''])).toBe('frontend, react');
  });

  it('adds typed chips, several at once', () => {
    expect(addChips('frontend', 'react, vue')).toBe('frontend, react, vue');
    expect(addChips('', 'frontend')).toBe('frontend');
    expect(addChips('frontend', 'Frontend')).toBe('frontend');
  });

  it('removes one chip, case ignored', () => {
    expect(removeChip('frontend, react', 'REACT')).toBe('frontend');
  });
});
