import { describe, expect, it } from 'vitest';
import type { BackgroundJob } from '../generated/prisma/client';
import { ownerOf } from './job-owner';
import { PermanentJobError } from './outbox.types';

const job = (userId: number | null) => ({ id: 7, kind: 'tailor', userId }) as BackgroundJob;

describe('ownerOf', () => {
  it('takes the owner from the job row', () => {
    expect(ownerOf(job(42))).toBe(42);
  });

  it('never runs a user job without an owner (no retries)', () => {
    expect(() => ownerOf(job(null))).toThrow(PermanentJobError);
  });
});
