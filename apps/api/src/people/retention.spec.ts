import { describe, expect, it } from 'vitest';
import { keptUntil, RETENTION_DAYS, retentionCutoff } from './retention';

const DAY = 24 * 60 * 60 * 1000;

describe('retention', () => {
  it('cuts off 90 days back', () => {
    const now = new Date('2026-12-02T12:00:00Z');
    expect(RETENTION_DAYS).toBe(90);
    expect(retentionCutoff(now).getTime()).toBe(now.getTime() - 90 * DAY);
  });

  it('keeps a contact 90 days after its last activity', () => {
    const last = new Date('2026-12-01T00:00:00Z');
    expect(keptUntil(last, false)?.toISOString()).toBe('2027-03-01T00:00:00.000Z');
  });

  it('has no end date while an application is active', () => {
    expect(keptUntil(new Date(), true)).toBeNull();
  });
});
