import { describe, expect, it } from 'vitest';
import { limitFrom, windowStart } from './usage.service';

describe('usage windows and limits', () => {
  it('starts a day window at midnight UTC and an hour window on the full hour', () => {
    const now = new Date('2026-12-03T17:45:12.345Z');
    expect(windowStart(now, 24 * 3600_000).toISOString()).toBe('2026-12-03T00:00:00.000Z');
    expect(windowStart(now, 3600_000).toISOString()).toBe('2026-12-03T17:00:00.000Z');
  });

  it('takes a whole number 0 or more from the environment, else the default', () => {
    expect(limitFrom('5', 20)).toBe(5);
    expect(limitFrom('0', 20)).toBe(0);
    expect(limitFrom(undefined, 20)).toBe(20);
    expect(limitFrom('', 20)).toBe(20);
    expect(limitFrom('-1', 20)).toBe(20);
    expect(limitFrom('2.5', 20)).toBe(20);
    expect(limitFrom('lots', 20)).toBe(20);
  });
});
