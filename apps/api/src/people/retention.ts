import type { ApplicationStatus } from '../generated/prisma/client';

/**
 * How long a contact is kept after its last activity: the newest proof, Keep, "I sent it", or a
 * reply from their email address that Gmail import saw (see PeopleService.sweepExpired).
 */
export const RETENTION_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Applications that keep their contacts: while you are in the middle of one, its contacts stay.
 * Saved is not an application yet; Rejected has ended.
 */
export const ACTIVE_APPLICATION: ApplicationStatus[] = ['APPLIED', 'INTERVIEWING', 'OFFER'];

/** Anything older than this is past the retention period at `now`. */
export function retentionCutoff(now: Date): Date {
  return new Date(now.getTime() - RETENTION_DAYS * DAY_MS);
}

/**
 * When a contact will be deleted, for the page to show ("Kept until ..."). Null while a linked
 * application is active: then the 90 days only start when it ends.
 */
export function keptUntil(lastActivityAt: Date, hasActiveApplication: boolean): Date | null {
  if (hasActiveApplication) return null;
  return new Date(lastActivityAt.getTime() + RETENTION_DAYS * DAY_MS);
}
