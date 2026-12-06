import type { OutreachMessage, OutreachThread } from './outreach';
import type {
  ContactReason,
  JobContact,
  OutreachChannel,
  OutreachPurpose,
  OutreachStatus,
} from './people';

/**
 * The small Outreach rules the website and the phone both show. The server checks the same rules
 * again (spec 5.1), so these only grey out what would be refused anyway.
 */

/** Where each kind of message can go. */
export const OUTREACH_PURPOSE_CHANNELS: Record<OutreachPurpose, readonly OutreachChannel[]> = {
  HIRING_MANAGER_INTRO: ['EMAIL', 'LINKEDIN', 'OTHER'],
  RECRUITER_INTRO: ['EMAIL', 'LINKEDIN', 'OTHER'],
  LINKEDIN_CONNECT: ['LINKEDIN'],
  LINKEDIN_MESSAGE: ['LINKEDIN'],
  REFERRAL_REQUEST: ['EMAIL', 'LINKEDIN', 'OTHER'],
  APPLICATION_FOLLOW_UP: ['EMAIL', 'OTHER'],
  INTERVIEW_THANK_YOU: ['EMAIL', 'LINKEDIN', 'OTHER'],
};
export const OUTREACH_PURPOSES = Object.keys(OUTREACH_PURPOSE_CHANNELS) as OutreachPurpose[];
export const OUTREACH_CHANNELS: OutreachChannel[] = ['EMAIL', 'LINKEDIN', 'OTHER'];
/** Your line on how you know someone, for a referral request (D8). */
export const OUTREACH_RELATION_MAX = 300;
/** A LinkedIn invitation note on a free account, the source line included (D10). */
export const LINKEDIN_NOTE_MAX = 200;

/** The status buttons, in the order they show, with the ones that move the thread on first. */
export const OUTREACH_STATUS_ORDER: OutreachStatus[] = [
  'READY',
  'SENT',
  'FOLLOW_UP_SENT',
  'REPLIED',
  'NO_RESPONSE',
  'DRAFTED',
  'CANCELLED',
];

/** The first channel that fits a kind of message; email only when they published an address. */
export function firstOutreachChannel(purpose: OutreachPurpose, hasEmail: boolean): OutreachChannel {
  const allowed = OUTREACH_PURPOSE_CHANNELS[purpose].filter((c) => hasEmail || c !== 'EMAIL');
  return allowed[0] ?? 'OTHER';
}

/** The kind of message a new one starts with: a recruiter intro for recruiters and HR. */
export function firstOutreachPurpose(contact: JobContact): OutreachPurpose {
  const role = contact.roleKindByUser ?? contact.roleKind;
  return role === 'RECRUITER' || role === 'HR' ? 'RECRUITER_INTRO' : 'HIRING_MANAGER_INTRO';
}

/** The text you copy: subject, message and, once, where their details came from. */
export function outreachCopyText(subject: string, body: string, sourceLine: string): string {
  const head = subject ? `${subject}\n\n` : '';
  return sourceLine ? `${head}${body}\n\n--\n${sourceLine}` : `${head}${body}`;
}

/** You may edit a step while it is not sent: the first message before "Sent", the next follow-up. */
export function outreachStepOpen(
  thread: OutreachThread,
  step: number,
  latest: OutreachMessage,
): boolean {
  if (!thread.allowedActions.includes('EDIT') || latest.sentAt) return false;
  return step === 0
    ? thread.status === 'DRAFTED' || thread.status === 'READY'
    : step === thread.followUpCount + 1;
}

/** How many characters the note may have once the source line is added. */
export function linkedInNoteMax(thread: OutreachThread, step: number, sourceLine: string) {
  if (thread.purpose !== 'LINKEDIN_CONNECT' || step !== 0) return undefined;
  return LINKEDIN_NOTE_MAX - (sourceLine ? sourceLine.length + 1 : 0);
}

/** The translation key of each status button. */
export function outreachStatusKey(status: OutreachStatus): string {
  const keys: Partial<Record<OutreachStatus, string>> = {
    READY: 'ready',
    SENT: 'sent',
    REPLIED: 'replied',
    NO_RESPONSE: 'noResponse',
    CANCELLED: 'cancel',
    DRAFTED: 'reopen',
  };
  return keys[status] ?? 'ready';
}

const WARNINGS = new Set(['OLD_EVIDENCE', 'UNCHECKED']);

/** The main reason a person is suggested, and a warning (old or unchecked proof) if any. */
export function splitReasons(reasons: ContactReason[]): {
  main: ContactReason | undefined;
  warning: ContactReason | undefined;
} {
  return {
    main: reasons.find((r) => !WARNINGS.has(r.code)),
    warning: reasons.find((r) => WARNINGS.has(r.code)),
  };
}

/** Messages to people of this job whose follow-up is due, for the banner at the top. */
export function dueOutreach(contacts: JobContact[]) {
  return contacts.flatMap((contact) =>
    contact.threads
      .filter((thread) => thread.status === 'FOLLOW_UP_DUE')
      .map((thread) => ({ contact, thread })),
  );
}

/** A follow-up date `days` from now, at noon UTC so the day is the same everywhere in Europe. */
export function followUpInDays(days: number, now = new Date()): string {
  const day = new Date(now.getTime() + days * 86_400_000).toISOString().slice(0, 10);
  return `${day}T12:00:00.000Z`;
}

/** Whole days since a date, at least 0 ("you wrote to them 6 days ago"). */
export function daysSince(iso: string, now = Date.now()): number {
  return Math.max(0, Math.floor((now - new Date(iso).getTime()) / 86_400_000));
}
