import type { EnqueueInput } from '../outbox/outbox.types';

export const OFFER_NOTES_JOB = 'offer-notes';
/** Bell: your offer notes for a job are ready. */
export const OFFER_NOTES = 'OFFER_NOTES';
/** The background job that writes one job's offer notes. One per user and job. */
export function offerNotesJob(userId: number, jobId: string): EnqueueInput {
  return {
    kind: OFFER_NOTES_JOB,
    userId,
    payload: { jobId },
    dedupeKey: `${OFFER_NOTES_JOB}:${userId}:${jobId}`,
    maxAttempts: 3,
  };
}
