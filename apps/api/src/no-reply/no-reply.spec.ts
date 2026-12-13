import { describe, expect, it } from 'vitest';
import { ApplicationStatus } from '../generated/prisma/enums';
import { isNoReplyDue, NO_REPLY_DAYS, noReplyCutoff } from './no-reply';

const DAY = 24 * 60 * 60 * 1000;
const now = new Date('2026-12-13T08:00:00Z');
const ago = (days: number) => new Date(now.getTime() - days * DAY);

describe('no reply after 30 days', () => {
  it('the cutoff is 30 days back', () => {
    expect(NO_REPLY_DAYS).toBe(30);
    expect(noReplyCutoff(now)).toEqual(ago(30));
  });

  it('moves an Applied job with no news for 30 days', () => {
    const app = { status: ApplicationStatus.APPLIED, statusChangedAt: ago(30), followedUpAt: null };
    expect(isNoReplyDue(app, now)).toBe(true);
    expect(isNoReplyDue({ ...app, statusChangedAt: ago(29) }, now)).toBe(false);
  });

  it('a follow-up restarts the 30 days', () => {
    const app = {
      status: ApplicationStatus.APPLIED,
      statusChangedAt: ago(40),
      followedUpAt: ago(10),
    };
    expect(isNoReplyDue(app, now)).toBe(false);
    expect(isNoReplyDue({ ...app, followedUpAt: ago(31) }, now)).toBe(true);
  });

  it('never touches Interviewing or Offer', () => {
    for (const status of [ApplicationStatus.INTERVIEWING, ApplicationStatus.OFFER]) {
      expect(isNoReplyDue({ status, statusChangedAt: ago(90), followedUpAt: null }, now)).toBe(
        false,
      );
    }
  });
});
