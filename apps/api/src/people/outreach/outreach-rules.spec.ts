import { describe, expect, it } from 'vitest';
import type { ThreadState } from './outreach-rules';
import {
  allowedStatuses,
  applyStatus,
  canPlanFollowUp,
  cleanText,
  defaultPurpose,
  nextFollowUpStep,
  startProblem,
  tooLong,
  validEventDate,
  validFollowUpDate,
} from './outreach-rules';

const NOW = new Date('2026-12-10T10:00:00Z');
const day = (n: number) => new Date(NOW.getTime() + n * 24 * 60 * 60 * 1000);

const drafted: ThreadState = {
  status: 'DRAFTED',
  followUpAt: null,
  followUpCount: 0,
  sentAt: null,
  repliedAt: null,
  closedAt: null,
};
const noApp = { hasEmail: true, relationNote: null, application: null };

describe('startProblem', () => {
  it('allows an intro by email or LinkedIn', () => {
    expect(startProblem('HIRING_MANAGER_INTRO', 'EMAIL', noApp, NOW)).toBeNull();
    expect(startProblem('RECRUITER_INTRO', 'LINKEDIN', noApp, NOW)).toBeNull();
  });

  it('needs their published email for the email channel', () => {
    const ctx = { ...noApp, hasEmail: false };
    expect(startProblem('HIRING_MANAGER_INTRO', 'EMAIL', ctx, NOW)).toBe('CHANNEL');
    expect(startProblem('HIRING_MANAGER_INTRO', 'OTHER', ctx, NOW)).toBeNull();
  });

  it('keeps LinkedIn kinds on LinkedIn', () => {
    expect(startProblem('LINKEDIN_CONNECT', 'EMAIL', noApp, NOW)).toBe('CHANNEL');
    expect(startProblem('LINKEDIN_CONNECT', 'LINKEDIN', noApp, NOW)).toBeNull();
  });

  it('needs your own line for a referral (D8)', () => {
    expect(startProblem('REFERRAL_REQUEST', 'EMAIL', noApp, NOW)).toBe('PURPOSE');
    const blank = { ...noApp, relationNote: '   ' };
    expect(startProblem('REFERRAL_REQUEST', 'EMAIL', blank, NOW)).toBe('PURPOSE');
    const said = { ...noApp, relationNote: 'We studied together at TU Berlin' };
    expect(startProblem('REFERRAL_REQUEST', 'EMAIL', said, NOW)).toBeNull();
  });

  it('needs an application for an application follow-up', () => {
    expect(startProblem('APPLICATION_FOLLOW_UP', 'EMAIL', noApp, NOW)).toBe('PURPOSE');
    const applied = { ...noApp, application: { status: 'APPLIED' as const, interviewAt: null } };
    expect(startProblem('APPLICATION_FOLLOW_UP', 'EMAIL', applied, NOW)).toBeNull();
  });

  it('needs an interview that happened for a thank-you', () => {
    const later = { ...noApp, application: { status: 'APPLIED' as const, interviewAt: day(2) } };
    expect(startProblem('INTERVIEW_THANK_YOU', 'EMAIL', later, NOW)).toBe('PURPOSE');
    const past = { ...noApp, application: { status: 'APPLIED' as const, interviewAt: day(-1) } };
    expect(startProblem('INTERVIEW_THANK_YOU', 'EMAIL', past, NOW)).toBeNull();
    const interviewing = {
      ...noApp,
      application: { status: 'INTERVIEWING' as const, interviewAt: null },
    };
    expect(startProblem('INTERVIEW_THANK_YOU', 'LINKEDIN', interviewing, NOW)).toBeNull();
  });
});

describe('defaultPurpose', () => {
  it('writes recruiters and HR a recruiter intro, everyone else a hiring manager intro', () => {
    expect(defaultPurpose('RECRUITER')).toBe('RECRUITER_INTRO');
    expect(defaultPurpose('HR')).toBe('RECRUITER_INTRO');
    expect(defaultPurpose('HIRING_LEAD')).toBe('HIRING_MANAGER_INTRO');
    expect(defaultPurpose('JOB_AD')).toBe('HIRING_MANAGER_INTRO');
  });
});

describe('status changes', () => {
  it('goes Drafted, Ready, Sent with a reminder 7 days later', () => {
    expect(allowedStatuses(drafted)).toEqual(['READY', 'SENT', 'CANCELLED']);
    const ready = applyStatus(drafted, 'READY', NOW);
    expect(ready?.status).toBe('READY');
    const sent = ready && applyStatus(ready, 'SENT', day(-2));
    expect(sent).toMatchObject({ status: 'SENT', sentAt: day(-2), followUpAt: day(5) });
  });

  it('never lets you set "follow-up due" or jump from Drafted to Replied', () => {
    expect(applyStatus(drafted, 'REPLIED', NOW)).toBeNull();
    expect(applyStatus(drafted, 'FOLLOW_UP_SENT', NOW)).toBeNull();
    expect(allowedStatuses(drafted)).not.toContain('FOLLOW_UP_DUE');
  });

  it('allows two follow-ups, then no more reminders (D4)', () => {
    const sent = applyStatus(drafted, 'SENT', NOW);
    const due: ThreadState = { ...sent!, status: 'FOLLOW_UP_DUE' };
    const first = applyStatus(due, 'FOLLOW_UP_SENT', day(7));
    expect(first).toMatchObject({ followUpCount: 1, followUpAt: day(14) });
    const second = applyStatus(first!, 'FOLLOW_UP_SENT', day(14));
    expect(second).toMatchObject({ followUpCount: 2, followUpAt: null });
    expect(applyStatus(second!, 'FOLLOW_UP_SENT', day(15))).toBeNull();
    expect(canPlanFollowUp(second!)).toBe(false);
    expect(nextFollowUpStep(first!)).toBe(2);
    expect(nextFollowUpStep(second!)).toBeNull();
  });

  it('stops reminders on Replied, No response and Cancelled', () => {
    const sent = applyStatus(drafted, 'SENT', NOW)!;
    expect(applyStatus(sent, 'REPLIED', day(1))).toMatchObject({
      status: 'REPLIED',
      repliedAt: day(1),
      followUpAt: null,
      closedAt: day(1),
    });
    expect(applyStatus(sent, 'NO_RESPONSE', day(1))).toMatchObject({ followUpAt: null });
    const cancelled = applyStatus(sent, 'CANCELLED', day(1))!;
    expect(cancelled.followUpAt).toBeNull();
    // A cancelled message can be opened again as a draft.
    expect(applyStatus(cancelled, 'DRAFTED', day(2))).toMatchObject({
      status: 'DRAFTED',
      closedAt: null,
    });
  });

  it('still takes a late reply after No response', () => {
    const silent = applyStatus(applyStatus(drafted, 'SENT', NOW)!, 'NO_RESPONSE', day(20))!;
    expect(applyStatus(silent, 'REPLIED', day(25))?.status).toBe('REPLIED');
    expect(applyStatus(silent, 'SENT', day(25))).toBeNull();
  });
});

describe('dates', () => {
  it('takes a sent date up to 30 days before the start, never in the future', () => {
    expect(validEventDate(day(-1), NOW, NOW)).toBe(true);
    expect(validEventDate(day(-30), NOW, NOW)).toBe(true);
    expect(validEventDate(day(-31), NOW, NOW)).toBe(false);
    expect(validEventDate(day(1), NOW, NOW)).toBe(false);
  });

  it('takes a reminder from tomorrow up to 60 days ahead', () => {
    expect(validFollowUpDate(new Date('2026-12-10T23:00:00Z'), NOW)).toBe(false);
    expect(validFollowUpDate(new Date('2026-12-11T00:00:00Z'), NOW)).toBe(true);
    expect(validFollowUpDate(new Date('2027-02-08T12:00:00Z'), NOW)).toBe(true);
    expect(validFollowUpDate(new Date('2027-02-09T00:00:00Z'), NOW)).toBe(false);
  });
});

describe('text', () => {
  it('keeps plain text: trimmed, no control characters, line breaks kept', () => {
    expect(cleanText('  Hello\r\nAnna\u0007 \t ')).toBe('Hello\nAnna');
  });

  it('limits a LinkedIn note to 200 characters with its source line, others to 5,000', () => {
    const line = '(Found on the team page of Acme, 2026-12-01.)';
    const room = 200 - line.length - 1;
    expect(
      tooLong('LINKEDIN_CONNECT', { subject: '', body: 'x'.repeat(room), sourceLine: line }),
    ).toBeNull();
    expect(
      tooLong('LINKEDIN_CONNECT', { subject: '', body: 'x'.repeat(room + 1), sourceLine: line }),
    ).toEqual({ field: 'body', max: room });
    const plain = { subject: '', body: 'x'.repeat(5000), sourceLine: 'long line' };
    expect(tooLong('HIRING_MANAGER_INTRO', plain)).toBeNull();
    expect(tooLong('HIRING_MANAGER_INTRO', { ...plain, subject: 's'.repeat(201) })).toEqual({
      field: 'subject',
      max: 200,
    });
  });
});
