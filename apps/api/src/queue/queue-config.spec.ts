import { describe, expect, it } from 'vitest';
import { RM_LANE } from '../resume-matcher/rm-background';
import { bullJobId, checkQueueDriver, isAiJob, permitWaitMs, queueFor } from './queue-config';

describe('checkQueueDriver', () => {
  it('starts with no QUEUE_DRIVER or with bullmq', () => {
    expect(() => {
      checkQueueDriver({}, []);
    }).not.toThrow();
    expect(() => {
      checkQueueDriver({ QUEUE_DRIVER: ' BullMQ ' }, []);
    }).not.toThrow();
  });

  it('stops the start for the retired postgres queue (or a typo), and says what to do', () => {
    for (const value of ['postgres', 'redis']) {
      expect(() => {
        checkQueueDriver({ QUEUE_DRIVER: value }, []);
      }).toThrow(/Postgres queue was retired.*set it to bullmq/);
    }
  });
});

describe('queueFor', () => {
  it('sends each kind of job to its queue', () => {
    expect(queueFor({ kind: 'tailor', lane: RM_LANE })).toBe('resume-matcher');
    expect(queueFor({ kind: 'apply-kits', lane: null })).toBe('ai');
    expect(queueFor({ kind: 'people-search', lane: null })).toBe('ai');
    expect(queueFor({ kind: 'gmail-send', lane: null })).toBe('email');
    expect(queueFor({ kind: 'fan-out:gmail-replies', lane: null })).toBe('sync');
    expect(queueFor({ kind: 'weekly-report', lane: null })).toBe('system');
    expect(isAiJob({ kind: 'apply-kits', lane: null })).toBe(true);
    expect(isAiJob({ kind: 'weekly-report', lane: null })).toBe(false);
  });

  it('names the BullMQ job after the outbox row', () => {
    expect(bullJobId(42)).toBe('bj-42');
  });
});

describe('permitWaitMs', () => {
  it('waits 3 to 10 seconds at random', () => {
    expect(permitWaitMs(() => 0, {})).toBe(3_000);
    expect(permitWaitMs(() => 0.999_999, {})).toBe(9_999);
  });

  it('takes a shorter wait from QUEUE_PERMIT_WAIT_MS', () => {
    expect(permitWaitMs(() => 0, { QUEUE_PERMIT_WAIT_MS: '100' })).toBe(100);
  });
});
