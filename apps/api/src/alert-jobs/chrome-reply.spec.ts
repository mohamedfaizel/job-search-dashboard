import { describe, expect, it } from 'vitest';
import { chromeRef } from './chrome-reply';

describe('Claude in Chrome reply', () => {
  it('gives every job the same short code', () => {
    expect(chromeRef('job-1')).toMatch(/^js-[\da-f]{6}$/);
    expect(chromeRef('job-1')).toBe(chromeRef('job-1'));
    expect(chromeRef('job-1')).not.toBe(chromeRef('job-2'));
  });
});
