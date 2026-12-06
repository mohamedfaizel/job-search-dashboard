import type {
  ApplicationStatus,
  ContactRoleKind,
  OutreachChannel,
  OutreachPurpose,
  OutreachStatus,
} from '../../generated/prisma/client';

/**
 * The rules of Phase 2.2 and 2.3, with no database: which message kinds and channels are
 * allowed, which status changes you may make, and the follow-up dates. The app never sends
 * anything; every status here is only your note of what you did.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/** At most this many follow-ups per thread (D4). */
export const MAX_FOLLOW_UPS = 2;
/** The reminder after "I sent it" or a follow-up (D4). */
export const FOLLOW_UP_DAYS = 7;
/** You can set a follow-up date from tomorrow up to this many days ahead. */
export const MAX_FOLLOW_UP_DAYS = 60;
/** A "sent" date you give may be at most this many days before the thread was started. */
export const EARLIEST_SENT_DAYS = 30;
/** One account cannot grow the tables without bound. */
export const MAX_THREADS_PER_USER = 300;
export const MAX_REVISIONS_PER_STEP = 20;
/** Text limits; the LinkedIn connection note is short, including the source line. */
export const MAX_SUBJECT = 200;
export const MAX_BODY = 5000;
export const MAX_LINKEDIN_NOTE = 200;
export const MAX_RELATION_NOTE = 300;
/** A soft warning when you wrote to the same person about another job this recently (W6). */
export const RECENT_OTHER_JOB_DAYS = 14;

/** Statuses after the first message went out. */
export const SENT_STATES: readonly OutreachStatus[] = ['SENT', 'FOLLOW_UP_DUE', 'FOLLOW_UP_SENT'];
/** Statuses that are not finished (Replied, No response and Cancelled are). */
export const OPEN_STATES: readonly OutreachStatus[] = ['DRAFTED', 'READY', ...SENT_STATES];
/** You can edit and regenerate the text while it is not sent yet. */
export const EDITABLE_STATES: readonly OutreachStatus[] = ['DRAFTED', 'READY'];

/** Where each kind of message can go (spec 5.1). OTHER is "I send it another way". */
export const PURPOSE_CHANNELS: Record<OutreachPurpose, readonly OutreachChannel[]> = {
  HIRING_MANAGER_INTRO: ['EMAIL', 'LINKEDIN', 'OTHER'],
  RECRUITER_INTRO: ['EMAIL', 'LINKEDIN', 'OTHER'],
  LINKEDIN_CONNECT: ['LINKEDIN'],
  LINKEDIN_MESSAGE: ['LINKEDIN'],
  REFERRAL_REQUEST: ['EMAIL', 'LINKEDIN', 'OTHER'],
  APPLICATION_FOLLOW_UP: ['EMAIL', 'OTHER'],
  INTERVIEW_THANK_YOU: ['EMAIL', 'LINKEDIN', 'OTHER'],
};

/** The kind "I sent it" used before threads existed, from their role on the job. */
export function defaultPurpose(roleKind: ContactRoleKind): OutreachPurpose {
  return roleKind === 'RECRUITER' || roleKind === 'HR' ? 'RECRUITER_INTRO' : 'HIRING_MANAGER_INTRO';
}

/** What decides whether a kind of message makes sense now. */
export interface PurposeContext {
  hasEmail: boolean;
  /** Your line on how you know them (referrals only, D8). */
  relationNote: string | null;
  application: { status: ApplicationStatus; interviewAt: Date | null } | null;
}

/** Why a start is refused, or null when it is allowed. */
export type StartProblem = 'PURPOSE' | 'CHANNEL' | null;

/**
 * Is this kind of message on this channel allowed now? A referral needs your own line (D8); a
 * follow-up on an application needs one you applied for; a thank-you needs an interview that
 * has happened (or the job in Interviewing); email needs their published address.
 */
export function startProblem(
  purpose: OutreachPurpose,
  channel: OutreachChannel,
  ctx: PurposeContext,
  now: Date,
): StartProblem {
  if (!PURPOSE_CHANNELS[purpose].includes(channel)) return 'CHANNEL';
  if (channel === 'EMAIL' && !ctx.hasEmail) return 'CHANNEL';
  const app = ctx.application;
  switch (purpose) {
    case 'REFERRAL_REQUEST':
      return ctx.relationNote?.trim() ? null : 'PURPOSE';
    case 'APPLICATION_FOLLOW_UP':
      return app?.status === 'APPLIED' ? null : 'PURPOSE';
    case 'INTERVIEW_THANK_YOU':
      return app?.status === 'INTERVIEWING' || (app?.interviewAt && app.interviewAt <= now)
        ? null
        : 'PURPOSE';
    default:
      return null;
  }
}

/** The thread fields a status change can touch. */
export interface ThreadState {
  status: OutreachStatus;
  followUpAt: Date | null;
  followUpCount: number;
  sentAt: Date | null;
  repliedAt: Date | null;
  closedAt: Date | null;
}

/** The statuses you may set yourself. FOLLOW_UP_DUE is only set by the reminder. */
export type UserStatus = Exclude<OutreachStatus, 'FOLLOW_UP_DUE'>;

/**
 * The transition table (spec 6): from which statuses you may go to each one. Replied is also
 * allowed after No response: a late answer still counts.
 */
const FROM: Record<UserStatus, readonly OutreachStatus[]> = {
  DRAFTED: ['READY', 'CANCELLED'],
  READY: ['DRAFTED'],
  SENT: ['DRAFTED', 'READY'],
  FOLLOW_UP_SENT: SENT_STATES,
  REPLIED: [...SENT_STATES, 'NO_RESPONSE'],
  NO_RESPONSE: SENT_STATES,
  CANCELLED: OPEN_STATES,
};

/** Statuses you could move this thread to now. */
export function allowedStatuses(state: ThreadState): UserStatus[] {
  return (Object.keys(FROM) as UserStatus[]).filter(
    (to) => FROM[to].includes(state.status) && extraRule(state, to),
  );
}

function extraRule(state: ThreadState, to: UserStatus): boolean {
  return to !== 'FOLLOW_UP_SENT' || state.followUpCount < MAX_FOLLOW_UPS;
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS);
}

/**
 * The thread after you set a status at `at` (today or a date you gave), or null when the
 * change is not in the table. Sent and follow-up sent plan the next reminder 7 days later,
 * while fewer than 2 follow-ups went out; finished threads have no reminder.
 */
export function applyStatus(state: ThreadState, to: UserStatus, at: Date): ThreadState | null {
  if (!allowedStatuses(state).includes(to)) return null;
  switch (to) {
    case 'DRAFTED':
      // Back to drafting: "Ready" undone, or a cancelled thread opened again.
      return { ...state, status: 'DRAFTED', closedAt: null };
    case 'READY':
      return { ...state, status: 'READY' };
    case 'SENT':
      return {
        ...state,
        status: 'SENT',
        sentAt: at,
        followUpAt: addDays(at, FOLLOW_UP_DAYS),
        closedAt: null,
      };
    case 'FOLLOW_UP_SENT': {
      const count = state.followUpCount + 1;
      return {
        ...state,
        status: 'FOLLOW_UP_SENT',
        followUpCount: count,
        followUpAt: count < MAX_FOLLOW_UPS ? addDays(at, FOLLOW_UP_DAYS) : null,
      };
    }
    case 'REPLIED':
      return { ...state, status: 'REPLIED', repliedAt: at, followUpAt: null, closedAt: at };
    case 'NO_RESPONSE':
    case 'CANCELLED':
      return { ...state, status: to, followUpAt: null, closedAt: at };
  }
}

/** Is a "sent" or "replied" date you gave possible? Not in the future, not long before start. */
export function validEventDate(at: Date, threadCreatedAt: Date, now: Date): boolean {
  return at <= now && at >= addDays(threadCreatedAt, -EARLIEST_SENT_DAYS);
}

function startOfUtcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

/** A follow-up date you pick: from tomorrow (UTC) up to 60 days ahead. */
export function validFollowUpDate(date: Date, now: Date): boolean {
  const today = startOfUtcDay(now);
  return date >= addDays(today, 1) && date < addDays(today, MAX_FOLLOW_UP_DAYS + 1);
}

/** You can plan a follow-up while the thread is sent and has follow-ups left. */
export function canPlanFollowUp(state: ThreadState): boolean {
  return SENT_STATES.includes(state.status) && state.followUpCount < MAX_FOLLOW_UPS;
}

/** The step a new follow-up draft goes to (1 or 2), or null when none may be started. */
export function nextFollowUpStep(state: ThreadState): number | null {
  return canPlanFollowUp(state) ? state.followUpCount + 1 : null;
}

/**
 * Text you saved: plain text, trimmed, control characters removed (tabs and line breaks stay),
 * line endings made "\n".
 */
export function cleanText(text: string): string {
  return (
    text
      .replaceAll('\r\n', '\n')
      // eslint-disable-next-line no-control-regex -- removing control characters is the point
      .replaceAll(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
      .trim()
  );
}

/** Why a text is too long for this kind, or null when it fits. */
export function tooLong(
  purpose: OutreachPurpose,
  text: { subject: string; body: string; sourceLine: string },
): { field: 'subject' | 'body'; max: number } | null {
  if (text.subject.length > MAX_SUBJECT) return { field: 'subject', max: MAX_SUBJECT };
  if (purpose === 'LINKEDIN_CONNECT') {
    // A LinkedIn note has 200 characters (D10), and its short source line goes with it.
    const max = MAX_LINKEDIN_NOTE - (text.sourceLine ? text.sourceLine.length + 1 : 0);
    return text.body.length > max ? { field: 'body', max } : null;
  }
  return text.body.length > MAX_BODY ? { field: 'body', max: MAX_BODY } : null;
}
