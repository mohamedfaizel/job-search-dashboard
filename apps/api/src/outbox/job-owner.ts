import type { BackgroundJob } from '../generated/prisma/client';
import { PermanentJobError } from './outbox.types';

/**
 * The account a background job works for. It comes from the job's own database row (set by the
 * API from the signed-in user when it was saved), never from the payload, so a payload can't
 * point a job at someone else's data. A user job without an owner is never run: it ends at once.
 */
export function ownerOf(job: BackgroundJob): number {
  if (job.userId === null) {
    throw new PermanentJobError(`Job ${String(job.id)} (${job.kind}) has no owner`);
  }
  return job.userId;
}
