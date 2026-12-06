import type {
  ContactRoleKind,
  OutreachEventType,
  OutreachStatus,
  OutreachThread,
  Prisma,
} from '../../generated/prisma/client';
import { OutreachStatus as Status } from '../../generated/prisma/client';
import type { ThreadState } from './outreach-rules';
import { addDays, defaultPurpose, EDITABLE_STATES, FOLLOW_UP_DAYS } from './outreach-rules';

type Tx = Prisma.TransactionClient;

export type EventRow = {
  id: number;
  type: OutreachEventType;
  at: Date;
  data: unknown;
  dedupeKey: string | null;
};

/** The thread before a change, kept on its event so "Undo" can put it back. */
export interface Before {
  status: OutreachStatus;
  followUpAt: string | null;
  followUpCount: number;
  sentAt: string | null;
  repliedAt: string | null;
  closedAt: string | null;
  /** The old "I sent it" date on the person's job link, when the change touched it. */
  linkSentAt?: string | null;
}

export interface EventData {
  before?: Before;
  status?: OutreachStatus;
  messageId?: number;
  step?: number;
  revision?: number;
  undid?: number;
}

export const iso = (date: Date | null) => (date ? date.toISOString() : null);
export const date = (text: string | null | undefined) => (text ? new Date(text) : null);

export function stateOf(thread: ThreadState): ThreadState {
  const { status, followUpAt, followUpCount, sentAt, repliedAt, closedAt } = thread;
  return { status, followUpAt, followUpCount, sentAt, repliedAt, closedAt };
}

export function snapshot(thread: ThreadState): Before {
  return {
    status: thread.status,
    followUpAt: iso(thread.followUpAt),
    followUpCount: thread.followUpCount,
    sentAt: iso(thread.sentAt),
    repliedAt: iso(thread.repliedAt),
    closedAt: iso(thread.closedAt),
  };
}

export function dataOf(event: { data: unknown }): EventData {
  return typeof event.data === 'object' && event.data !== null ? event.data : {};
}

/** Only your own status changes can be undone, once: not background events, not an undo. */
export function undoable(event: EventRow | undefined): boolean {
  return !!event && event.dedupeKey === null && event.type !== 'UNDONE' && !!dataOf(event).before;
}

/**
 * The old "I sent it" tick (markOutreachSent) keeps the person's first message thread in step:
 * ticking marks it sent (made if needed, with a reminder 7 days later); unticking puts it back.
 * A thread the tick made, with no saved text, is deleted again. Runs in the caller's
 * transaction; safe to repeat. Returns the thread that now waits for a reminder, if any.
 */
export async function syncSentThread(
  tx: Tx,
  input: {
    userId: number;
    contactId: number;
    jobId: string;
    roleKind: ContactRoleKind;
    hasEmail: boolean;
    language: string;
    sentAt: Date | null;
    linkSentAt: Date | null;
  },
): Promise<OutreachThread | null> {
  const { userId, contactId, jobId, sentAt } = input;
  const purpose = defaultPurpose(input.roleKind);
  const thread = await tx.outreachThread.findUnique({
    where: { userId_contactId_jobId_purpose: { userId, contactId, jobId, purpose } },
    include: { _count: { select: { messages: true } } },
  });
  const event = (row: OutreachThread, type: OutreachEventType, data: EventData) =>
    tx.outreachEvent.create({
      data: {
        threadId: row.id,
        userId,
        type,
        at: sentAt ?? new Date(),
        data: data as Prisma.InputJsonObject,
      },
    });
  if (sentAt) {
    if (thread && !EDITABLE_STATES.includes(thread.status)) return null;
    const next = {
      status: Status.SENT,
      sentAt,
      followUpAt: addDays(sentAt, FOLLOW_UP_DAYS),
      closedAt: null,
    };
    if (thread) {
      const updated = await tx.outreachThread.update({ where: { id: thread.id }, data: next });
      await event(thread, 'SENT', {
        before: { ...snapshot(thread), linkSentAt: iso(input.linkSentAt) },
        status: 'SENT',
      });
      return updated;
    }
    const created = await tx.outreachThread.create({
      data: {
        userId,
        contactId,
        jobId,
        purpose,
        channel: input.hasEmail ? 'EMAIL' : 'OTHER',
        language: input.language,
        ...next,
      },
    });
    await event(created, 'SENT', { status: 'SENT' });
    return created;
  }
  if (!thread || thread.status !== 'SENT' || thread.followUpCount > 0) return null;
  if (thread._count.messages === 0) {
    await tx.outreachThread.delete({ where: { id: thread.id } });
    return null;
  }
  await tx.outreachThread.update({
    where: { id: thread.id },
    data: { status: 'DRAFTED', sentAt: null, followUpAt: null },
  });
  await event(thread, 'UNDONE', { status: 'DRAFTED' });
  return null;
}
