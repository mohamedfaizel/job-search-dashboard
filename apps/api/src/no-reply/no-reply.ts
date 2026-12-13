import { ApplicationStatus } from '../generated/prisma/enums';

/** Days in Applied with no news (since you applied or last followed up) before "No reply". */
export const NO_REPLY_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/** The latest moment an application may have changed and still count as "no news". */
export function noReplyCutoff(now: Date): Date {
  return new Date(now.getTime() - NO_REPLY_DAYS * DAY_MS);
}

/**
 * True when an application has waited long enough: it is still Applied, and nothing happened
 * for NO_REPLY_DAYS since you applied or since your last follow-up. Interviewing and Offer are
 * never touched: the employer already answered.
 */
export function isNoReplyDue(
  app: { status: ApplicationStatus; statusChangedAt: Date; followedUpAt: Date | null },
  now: Date,
): boolean {
  if (app.status !== ApplicationStatus.APPLIED) return false;
  const since = Math.max(app.statusChangedAt.getTime(), app.followedUpAt?.getTime() ?? 0);
  return since <= noReplyCutoff(now).getTime();
}
