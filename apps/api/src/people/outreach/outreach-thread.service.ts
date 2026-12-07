import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { apiError } from '../../common/api-error';
import type {
  AiProvider,
  OutreachEventType,
  OutreachMessage,
  OutreachOrigin,
  OutreachThread,
  Prisma,
} from '../../generated/prisma/client';
import { OutreachStatus } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import type { Draft } from '../outreach-draft';
import { draftLanguage, OutreachService } from '../outreach.service';
import { PeopleService } from '../people.service';
import { UsageService } from '../usage.service';
import { FollowUpService, noResponseKey } from './follow-up.service';
import type { UserStatus } from './outreach-rules';
import {
  addDays,
  allowedStatuses,
  applyStatus,
  canPlanFollowUp,
  cleanText,
  EDITABLE_STATES,
  MAX_FOLLOW_UPS,
  MAX_REVISIONS_PER_STEP,
  MAX_THREADS_PER_USER,
  nextFollowUpStep,
  RECENT_OTHER_JOB_DAYS,
  SENT_STATES,
  startProblem,
  tooLong,
  validEventDate,
  validFollowUpDate,
} from './outreach-rules';
import type { TemplateInput } from './outreach-templates';
import type {
  ImproveOutreachInput,
  ImprovedRevisionModel,
  OutreachFollowUpModel,
  OutreachMessageModel,
  OutreachThreadModel,
  OutreachThreadSummaryModel,
  SaveOutreachRevisionInput,
  SetOutreachFollowUpInput,
  SetOutreachStatusInput,
  StartOutreachInput,
  StartOutreachResultModel,
  RecentOutreachModel,
} from './outreach.model';
import { OutreachAction } from './outreach.model';
import type { EventData, EventRow } from './thread-events';
import { dataOf, date, iso, snapshot, stateOf, undoable } from './thread-events';

type Tx = Prisma.TransactionClient;
type FullThread = OutreachThread & { messages: OutreachMessage[]; events: EventRow[] };

/** Events shown in a thread's history; older ones stay in the database and the export. */
const SHOWN_EVENTS = 50;
/** The reminder list looks this far ahead by default. */
const FOLLOW_UPS_AHEAD_DAYS = 7;
const MAX_FOLLOW_UPS_LISTED = 100;

class TooManyRequests extends HttpException {
  constructor(body: object) {
    super(body, HttpStatus.TOO_MANY_REQUESTS);
  }
}

const EVENT_FOR: Record<UserStatus, OutreachEventType> = {
  DRAFTED: 'REOPENED',
  READY: 'READY',
  SENT: 'SENT',
  FOLLOW_UP_SENT: 'FOLLOW_UP_SENT',
  REPLIED: 'REPLIED',
  NO_RESPONSE: 'NO_RESPONSE',
  CANCELLED: 'CANCELLED',
};

/**
 * Saved messages to a person you found (Phase 2.2) and their follow-up status (2.3). Every
 * version is kept (up to 20 per step), every change is a dated event, and the app never sends
 * anything: "Sent" is your note. All reads and writes are limited to your own threads; each
 * thread's changes run one at a time (a row lock), so two clicks never both apply.
 */
@Injectable()
export class OutreachThreadService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly people: PeopleService,
    private readonly usage: UsageService,
    private readonly drafts: OutreachService,
    private readonly reminders: FollowUpService,
  ) {}

  /** Start a message, or open the one that already exists for this person, job and kind. */
  async start(userId: number, input: StartOutreachInput): Promise<StartOutreachResultModel> {
    await this.people.assertOutreachEnabled(userId);
    const where = { userId, contactId: input.contactId, jobId: input.jobId };
    const link = await this.prisma.contactJob.findFirst({
      where,
      select: { contact: { select: { email: true } }, job: { select: { language: true } } },
    });
    if (!link) throw apiError(NotFoundException, 'CONTACT_NOT_FOUND', 'This contact is not yours');
    const existing = await this.findExisting(userId, input);
    if (existing) return { thread: await this.thread(userId, existing), existing: true };

    const relationNote = input.relationNote?.trim() || null;
    const application = await this.prisma.application.findUnique({
      where: { userId_jobId: { userId, jobId: input.jobId } },
      select: { status: true, interviewAt: true },
    });
    const problem = startProblem(
      input.purpose,
      input.channel,
      { hasEmail: link.contact.email !== null, relationNote, application },
      new Date(),
    );
    if (problem === 'CHANNEL') {
      throw apiError(
        BadRequestException,
        'OUTREACH_CHANNEL_NOT_ALLOWED',
        'This kind of message cannot go this way',
        { channel: input.channel },
      );
    }
    if (problem === 'PURPOSE') {
      throw apiError(
        BadRequestException,
        'OUTREACH_PURPOSE_NOT_ALLOWED',
        'This kind of message does not fit this job yet',
        { purpose: input.purpose },
      );
    }
    await this.takeWrite(userId);
    if ((await this.prisma.outreachThread.count({ where: { userId } })) >= MAX_THREADS_PER_USER) {
      throw apiError(
        TooManyRequests,
        'OUTREACH_LIMIT',
        'You have the most messages one account can keep',
        {
          limit: MAX_THREADS_PER_USER,
        },
      );
    }
    const language = draftLanguage(input.language, link.job.language);
    const draft = await this.drafts.templateFor(
      userId,
      { ...where, language },
      {
        purpose: input.purpose,
        channel: input.channel,
        step: 0,
        relationNote,
        firstSubject: '',
      },
    );
    const now = new Date();
    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const thread = await tx.outreachThread.create({
          data: {
            ...where,
            purpose: input.purpose,
            channel: input.channel,
            language,
            relationNote,
          },
        });
        await this.addRevision(tx, thread, 0, draft, 'TEMPLATE');
        await this.addEvent(tx, thread, 'CREATED', now, { status: 'DRAFTED' });
        await touch(tx, userId, input.contactId, now);
        return thread.id;
      });
      return { thread: await this.thread(userId, created), existing: false };
    } catch (error) {
      // Two clicks at the same moment: the database kept one, so open that one.
      const again = await this.findExisting(userId, input);
      if (again) return { thread: await this.thread(userId, again), existing: true };
      throw error;
    }
  }

  /** Your own text as a new version ("You"). Editing a Ready message makes it Drafted again. */
  async saveRevision(
    userId: number,
    input: SaveOutreachRevisionInput,
  ): Promise<OutreachMessageModel> {
    await this.people.assertOutreachEnabled(userId);
    const subject = cleanText(input.subject);
    const body = cleanText(input.body);
    if (!body) throw apiError(BadRequestException, 'OUTREACH_EMPTY', 'Write a message first');
    await this.takeWrite(userId);
    return this.locked(userId, input.threadId, async (tx, thread) => {
      assertStepOpen(thread, input.step);
      const sourceLine = (latestOf(thread, input.step) ?? latestOf(thread, 0))?.sourceLine ?? '';
      const long = tooLong(thread.purpose, { subject, body, sourceLine });
      if (long) {
        throw apiError(BadRequestException, 'OUTREACH_TOO_LONG', 'This message is too long', {
          ...long,
        });
      }
      const saved = await this.addRevision(
        tx,
        thread,
        input.step,
        { subject, body, sourceLine },
        'USER',
      );
      await this.afterEdit(tx, thread, input.step);
      return toMessage(saved);
    });
  }

  /** A fresh template version of this step; older versions stay. */
  async regenerate(userId: number, threadId: number, step: number): Promise<OutreachMessageModel> {
    await this.people.assertOutreachEnabled(userId);
    const thread = await this.load(userId, threadId);
    assertStepOpen(thread, step);
    const draft = await this.template(userId, thread, step);
    await this.takeWrite(userId);
    return this.locked(userId, threadId, async (tx, current) => {
      assertStepOpen(current, step);
      const saved = await this.addRevision(tx, current, step, draft, 'TEMPLATE');
      await this.afterEdit(tx, current, step);
      return toMessage(saved);
    });
  }

  /**
   * "Improve with my AI key" on a saved step, optionally with a tone (Shorter, Warmer, More
   * formal). The result is saved as a new "AI" version with the sentences the checks removed;
   * a failed call leaves your versions as they were.
   */
  async improve(userId: number, input: ImproveOutreachInput): Promise<ImprovedRevisionModel> {
    await this.people.assertOutreachEnabled(userId);
    const thread = await this.load(userId, input.threadId);
    assertStepOpen(thread, input.step);
    const current = latestOf(thread, input.step);
    if (!current) throw notFound();
    // Follow-ups may build on your own sent text in this thread: at most the last 2.
    const earlier = thread.messages
      .filter((m) => m.sentAt && m.step < input.step)
      .sort((a, b) => b.step - a.step)
      .slice(0, 2)
      .map((m) => m.body);
    await this.takeWrite(userId);
    const improved = await this.drafts.improveSaved(userId, draftInput(thread), {
      template: templateInput(thread, input.step),
      tone: input.tone ?? null,
      current,
      earlier,
      relationAllowed:
        (thread.purpose === 'REFERRAL_REQUEST' && !!thread.relationNote) ||
        thread.status === 'REPLIED',
    });
    return this.locked(userId, input.threadId, async (tx, now) => {
      assertStepOpen(now, input.step);
      const saved = await this.addRevision(tx, now, input.step, improved, 'AI', {
        removed: improved.removed,
        aiProvider: improved.provider,
      });
      await this.afterEdit(tx, now, input.step);
      return {
        revision: toMessage(saved),
        removed: improved.removed,
        aiLeftToday: improved.aiLeftToday,
      };
    });
  }

  /** The draft of the next follow-up (step 1 or 2). Opening it again returns the same draft. */
  async startFollowUp(userId: number, threadId: number): Promise<OutreachMessageModel> {
    await this.people.assertOutreachEnabled(userId);
    const thread = await this.load(userId, threadId);
    const step = followUpStepOrThrow(thread);
    const ready = latestOf(thread, step);
    if (ready) return toMessage(ready);
    const draft = await this.template(userId, thread, step);
    await this.takeWrite(userId);
    return this.locked(userId, threadId, async (tx, current) => {
      if (followUpStepOrThrow(current) !== step) throw badChange(current.status, 'FOLLOW_UP_SENT');
      const again = latestOf(current, step);
      if (again) return toMessage(again);
      return toMessage(await this.addRevision(tx, current, step, draft, 'TEMPLATE'));
    });
  }

  /**
   * Ready, I sent it, Follow-up sent, Replied, No response, Cancelled or back to Drafted, as the
   * transition table allows. "Sent" plans a reminder 7 days later (D4); nothing is ever sent.
   */
  async setStatus(
    userId: number,
    input: SetOutreachStatusInput,
    now = new Date(),
  ): Promise<OutreachThreadModel> {
    await this.people.assertOutreachEnabled(userId);
    if (input.status === 'FOLLOW_UP_DUE') throw badChange(input.status, input.status);
    const to: UserStatus = input.status;
    const dated = to === 'SENT' || to === 'FOLLOW_UP_SENT' || to === 'REPLIED';
    const at = dated && input.at ? input.at : now;
    await this.takeWrite(userId);
    await this.changeStatus(
      userId,
      { threadId: input.threadId, status: to, messageId: input.messageId },
      at,
      now,
    );
    return this.thread(userId, input.threadId);
  }

  /**
   * Gmail sent this message version (G2): the same as your "I sent it", step 0 or a follow-up.
   * Safe to repeat: a version already marked sent changes nothing.
   */
  async recordSent(userId: number, messageId: number, at: Date): Promise<void> {
    const message = await this.prisma.outreachMessage.findFirst({
      where: { id: messageId, userId },
      select: { threadId: true, step: true, sentAt: true },
    });
    if (!message || message.sentAt) return;
    const status = message.step === 0 ? 'SENT' : 'FOLLOW_UP_SENT';
    await this.changeStatus(userId, { threadId: message.threadId, status, messageId }, at, at);
  }

  private async changeStatus(
    userId: number,
    input: { threadId: number; status: UserStatus; messageId?: number | undefined },
    at: Date,
    now: Date,
  ): Promise<void> {
    const to = input.status;
    await this.locked(userId, input.threadId, async (tx, thread) => {
      if (!validEventDate(at, thread.createdAt, now)) {
        throw apiError(
          BadRequestException,
          'OUTREACH_DATE_INVALID',
          'Pick a date that is not in the future',
        );
      }
      const before = stateOf(thread);
      const next = applyStatus(before, to, at);
      if (!next) throw badChange(thread.status, to);
      const data: EventData = { before: snapshot(before), status: to };
      if (to === 'SENT' || to === 'FOLLOW_UP_SENT') {
        const step = to === 'SENT' ? 0 : next.followUpCount;
        const message = pickMessage(thread, step, input.messageId);
        if (message) {
          await tx.outreachMessage.update({ where: { id: message.id }, data: { sentAt: at } });
          data.messageId = message.id;
        }
      }
      if (to === 'SENT') {
        // The old "I sent it" date on the job link, kept one more release for older apps.
        const link = await tx.contactJob.findUniqueOrThrow({
          where: { contactId_jobId: { contactId: thread.contactId, jobId: thread.jobId } },
          select: { sentAt: true, state: true },
        });
        data.before = { ...snapshot(before), linkSentAt: iso(link.sentAt) };
        await tx.contactJob.update({
          where: { contactId_jobId: { contactId: thread.contactId, jobId: thread.jobId } },
          data: { sentAt: at, ...(link.state === 'NEW' ? { state: 'KEPT' } : {}) },
        });
      }
      await tx.outreachThread.update({ where: { id: thread.id }, data: next });
      await this.reminders.schedule(tx, { id: thread.id, userId, followUpAt: next.followUpAt });
      await this.addEvent(tx, thread, EVENT_FOR[to], at, data);
      await touch(tx, userId, thread.contactId, now);
    });
  }

  /** Set or clear the reminder date: from tomorrow up to 60 days ahead, while one is left. */
  async setFollowUp(
    userId: number,
    input: SetOutreachFollowUpInput,
    now = new Date(),
  ): Promise<OutreachThreadModel> {
    await this.people.assertOutreachEnabled(userId);
    const when = input.followUpAt ?? null;
    if (when && !validFollowUpDate(when, now)) {
      throw apiError(
        BadRequestException,
        'FOLLOW_UP_DATE_INVALID',
        'Pick a date 1 to 60 days ahead',
      );
    }
    await this.takeWrite(userId);
    await this.locked(userId, input.threadId, async (tx, thread) => {
      if (!canPlanFollowUp(thread)) {
        if (thread.followUpCount >= MAX_FOLLOW_UPS) throw followUpLimit();
        throw badChange(thread.status, 'FOLLOW_UP_DUE');
      }
      const before = stateOf(thread);
      // A new date for a reminder that is already due puts it back to waiting.
      const status =
        thread.status === 'FOLLOW_UP_DUE' && when
          ? thread.followUpCount === 0
            ? OutreachStatus.SENT
            : OutreachStatus.FOLLOW_UP_SENT
          : thread.status;
      await tx.outreachThread.update({
        where: { id: thread.id },
        data: { followUpAt: when, status },
      });
      await this.reminders.schedule(tx, { id: thread.id, userId, followUpAt: when });
      await this.addEvent(tx, thread, 'FOLLOW_UP_SET', now, { before: snapshot(before), status });
      await touch(tx, userId, thread.contactId, now);
    });
    return this.thread(userId, input.threadId);
  }

  /** Puts back the thread as it was before your last change. Only once, only your changes. */
  async undo(userId: number, threadId: number, now = new Date()): Promise<OutreachThreadModel> {
    await this.people.assertOutreachEnabled(userId);
    await this.takeWrite(userId);
    await this.locked(userId, threadId, async (tx, thread) => {
      const last = await tx.outreachEvent.findFirst({
        where: { threadId, userId },
        orderBy: { id: 'desc' },
      });
      if (!last || !undoable(last)) {
        throw apiError(BadRequestException, 'OUTREACH_NOTHING_TO_UNDO', 'There is nothing to undo');
      }
      const { before, messageId } = dataOf(last);
      if (!before) throw new Error('undoable() checked before');
      const restored = {
        status: before.status,
        followUpAt: date(before.followUpAt),
        followUpCount: before.followUpCount,
        sentAt: date(before.sentAt),
        repliedAt: date(before.repliedAt),
        closedAt: date(before.closedAt),
      };
      await tx.outreachThread.update({ where: { id: thread.id }, data: restored });
      // A reminder date that comes back needs its job again (a no-op when it is still queued).
      await this.reminders.schedule(tx, { id: thread.id, userId, followUpAt: restored.followUpAt });
      if (messageId) {
        await tx.outreachMessage.updateMany({
          where: { id: messageId, threadId, userId },
          data: { sentAt: null },
        });
      }
      if (before.linkSentAt !== undefined) {
        await tx.contactJob.update({
          where: { contactId_jobId: { contactId: thread.contactId, jobId: thread.jobId } },
          data: { sentAt: date(before.linkSentAt) },
        });
      }
      await this.addEvent(tx, thread, 'UNDONE', now, { status: before.status, undid: last.id });
    });
    return this.thread(userId, threadId);
  }

  /** Deletes a thread with all its versions and history. Works even when Outreach is off. */
  async delete(userId: number, threadId: number): Promise<boolean> {
    const { count } = await this.prisma.outreachThread.deleteMany({
      where: { id: threadId, userId },
    });
    if (count === 0) throw notFound();
    return true;
  }

  /** One thread with its newest versions, history and what you may do next. */
  async thread(userId: number, threadId: number): Promise<OutreachThreadModel> {
    await this.people.assertOutreachEnabled(userId);
    const full = await this.load(userId, threadId);
    return Object.assign(toThread(full), await this.hints(userId, full));
  }

  /** All saved versions of one step, newest first (at most 20). */
  async revisions(userId: number, threadId: number, step: number): Promise<OutreachMessageModel[]> {
    await this.people.assertOutreachEnabled(userId);
    const thread = await this.load(userId, threadId);
    return thread.messages
      .filter((m) => m.step === step)
      .sort((a, b) => b.revision - a.revision)
      .map(toMessage);
  }

  /** Reminders due before this date (default a week ahead), soonest first. */
  async followUps(userId: number, dueBefore?: Date | null): Promise<OutreachFollowUpModel[]> {
    await this.people.assertOutreachEnabled(userId);
    const until = dueBefore ?? addDays(new Date(), FOLLOW_UPS_AHEAD_DAYS);
    const rows = await this.prisma.outreachThread.findMany({
      where: { userId, status: { in: [...SENT_STATES] }, followUpAt: { lte: until } },
      orderBy: { followUpAt: 'asc' },
      take: MAX_FOLLOW_UPS_LISTED,
      select: {
        id: true,
        jobId: true,
        contactId: true,
        purpose: true,
        status: true,
        followUpAt: true,
        contact: { select: { name: true } },
        link: { select: { job: { select: { title: true } } } },
      },
    });
    return rows.flatMap((row) =>
      row.followUpAt
        ? [
            {
              threadId: row.id,
              jobId: row.jobId,
              jobTitle: row.link.job.title,
              contactId: row.contactId,
              contactName: row.contact.name,
              purpose: row.purpose,
              status: row.status,
              followUpAt: row.followUpAt,
            },
          ]
        : [],
    );
  }

  /**
   * The short thread list for each person on the People tab or their detail page, keyed by
   * "contactId:jobId". Empty when Outreach is off for you, so nothing of it shows.
   */
  async summaries(
    userId: number,
    where: { jobId?: string; contactId?: number },
  ): Promise<Map<string, OutreachThreadSummaryModel[]>> {
    const result = new Map<string, OutreachThreadSummaryModel[]>();
    if (!(await this.people.outreachEnabledFor(userId))) return result;
    const rows = await this.prisma.outreachThread.findMany({
      where: { userId, ...where },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        contactId: true,
        jobId: true,
        purpose: true,
        channel: true,
        status: true,
        followUpAt: true,
        sentAt: true,
      },
    });
    for (const { contactId, jobId, ...summary } of rows) {
      const key = `${contactId}:${jobId}`;
      result.set(key, [...(result.get(key) ?? []), summary]);
    }
    return result;
  }

  /**
   * For each person, your newest message about another job in the last 14 days, so starting a
   * new one can say "you wrote to them 6 days ago". Empty when Outreach is off.
   */
  async recentElsewhere(
    userId: number,
    contactIds: number[],
    jobId: string,
    now = new Date(),
  ): Promise<Map<number, RecentOutreachModel>> {
    const result = new Map<number, RecentOutreachModel>();
    if (!contactIds.length || !(await this.people.outreachEnabledFor(userId))) return result;
    const rows = await this.prisma.outreachThread.findMany({
      where: {
        userId,
        contactId: { in: contactIds },
        jobId: { not: jobId },
        sentAt: { gte: addDays(now, -RECENT_OTHER_JOB_DAYS) },
      },
      orderBy: { sentAt: 'desc' },
      select: {
        contactId: true,
        jobId: true,
        sentAt: true,
        link: { select: { job: { select: { title: true } } } },
      },
    });
    for (const row of rows) {
      if (!row.sentAt || result.has(row.contactId)) continue;
      result.set(row.contactId, {
        jobId: row.jobId,
        jobTitle: row.link.job.title,
        sentAt: row.sentAt,
      });
    }
    return result;
  }

  // ---------- helpers ----------

  private async findExisting(userId: number, input: StartOutreachInput): Promise<number | null> {
    const row = await this.prisma.outreachThread.findUnique({
      where: {
        userId_contactId_jobId_purpose: {
          userId,
          contactId: input.contactId,
          jobId: input.jobId,
          purpose: input.purpose,
        },
      },
      select: { id: true },
    });
    return row?.id ?? null;
  }

  /**
   * Hints you confirm yourself; neither changes the status. "Looks like they replied" (D5): an
   * email from their address in your connected Gmail since you wrote. "No response?" (D3): the
   * daily sweep found no answer 14 days after your last message.
   */
  private async hints(
    userId: number,
    thread: FullThread,
  ): Promise<Pick<OutreachThreadModel, 'replyHint' | 'noResponseHint'>> {
    if (!SENT_STATES.includes(thread.status)) return { replyHint: null, noResponseHint: false };
    const [contact, hint] = await Promise.all([
      this.prisma.contact.findFirst({
        where: { id: thread.contactId, userId },
        select: { email: true },
      }),
      this.prisma.outreachEvent.findUnique({
        where: { dedupeKey: noResponseKey(thread.id, thread.followUpCount) },
        select: { id: true },
      }),
    ]);
    const reply =
      contact?.email && thread.sentAt
        ? await this.prisma.mailSuggestion.findFirst({
            where: {
              userId,
              fromAddress: { contains: contact.email, mode: 'insensitive' },
              receivedAt: { gte: thread.sentAt },
            },
            orderBy: { receivedAt: 'desc' },
            select: { receivedAt: true, subject: true },
          })
        : null;
    return { replyHint: reply, noResponseHint: hint !== null };
  }

  private async load(userId: number, threadId: number): Promise<FullThread> {
    const thread = await this.prisma.outreachThread.findFirst({
      where: { id: threadId, userId },
      include: {
        messages: true,
        events: { orderBy: { id: 'desc' }, take: SHOWN_EVENTS },
      },
    });
    if (!thread) throw notFound();
    return thread;
  }

  /**
   * Runs `work` with this thread's row locked, so changes to one thread happen one after the
   * other. Another user's thread is "not found", like a wrong id.
   */
  private async locked<T>(
    userId: number,
    threadId: number,
    work: (tx: Tx, thread: FullThread) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ id: number }[]>`
        SELECT "id" FROM "OutreachThread"
        WHERE "id" = ${threadId} AND "userId" = ${userId}
        FOR UPDATE`;
      if (rows.length === 0) throw notFound();
      const thread = await tx.outreachThread.findUniqueOrThrow({
        where: { id: threadId },
        include: { messages: true, events: { orderBy: { id: 'desc' }, take: 1 } },
      });
      return work(tx, thread);
    });
  }

  private async takeWrite(userId: number): Promise<void> {
    if ((await this.usage.take(userId, 'OUTREACH_WRITE')) === null) {
      const limit = this.usage.limit('OUTREACH_WRITE');
      throw apiError(TooManyRequests, 'OUTREACH_LIMIT', `At most ${limit} changes an hour`, {
        limit,
      });
    }
  }

  private async template(userId: number, thread: FullThread, step: number): Promise<Draft> {
    return this.drafts.templateFor(userId, draftInput(thread), templateInput(thread, step));
  }

  /**
   * Saves the next version of a step. Only the newest 20 stay; older ones go in the same
   * transaction, except a version you marked sent.
   */
  private async addRevision(
    tx: Tx,
    thread: OutreachThread,
    step: number,
    text: Draft,
    origin: OutreachOrigin,
    ai: { removed: string[]; aiProvider: AiProvider } | null = null,
  ): Promise<OutreachMessage> {
    const top = await tx.outreachMessage.aggregate({
      where: { threadId: thread.id, step },
      _max: { revision: true },
    });
    const saved = await tx.outreachMessage.create({
      data: {
        threadId: thread.id,
        userId: thread.userId,
        step,
        revision: (top._max.revision ?? 0) + 1,
        subject: text.subject,
        body: text.body,
        sourceLine: text.sourceLine,
        origin,
        ...(ai ? { removed: ai.removed, aiProvider: ai.aiProvider } : {}),
      },
    });
    const old = await tx.outreachMessage.findMany({
      where: { threadId: thread.id, step, sentAt: null },
      orderBy: { revision: 'desc' },
      skip: MAX_REVISIONS_PER_STEP,
      select: { id: true },
    });
    if (old.length > 0) {
      await tx.outreachMessage.deleteMany({ where: { id: { in: old.map((m) => m.id) } } });
    }
    return saved;
  }

  /** After a new version: a Ready first message is Drafted again (spec 6). */
  private async afterEdit(tx: Tx, thread: FullThread, step: number): Promise<void> {
    const revision = latestOf(thread, step)?.revision ?? 0;
    const status = step === 0 && thread.status === 'READY' ? 'DRAFTED' : thread.status;
    if (status !== thread.status) {
      await tx.outreachThread.update({ where: { id: thread.id }, data: { status } });
    }
    await this.addEvent(tx, thread, 'REVISED', new Date(), {
      step,
      revision: revision + 1,
      status,
    });
    await touch(tx, thread.userId, thread.contactId, new Date());
  }

  private async addEvent(
    tx: Tx,
    thread: OutreachThread,
    type: OutreachEventType,
    at: Date,
    data: EventData,
  ): Promise<void> {
    await tx.outreachEvent.create({
      data: {
        threadId: thread.id,
        userId: thread.userId,
        type,
        at,
        data: data as Prisma.InputJsonObject,
      },
    });
  }
}

function draftInput(thread: OutreachThread) {
  return { contactId: thread.contactId, jobId: thread.jobId, language: thread.language };
}

function templateInput(thread: FullThread, step: number): TemplateInput {
  return {
    purpose: thread.purpose,
    channel: thread.channel,
    step,
    relationNote: thread.relationNote,
    firstSubject: latestOf(thread, 0)?.subject ?? '',
  };
}

/** Writing to someone is activity: the person's 90 days start again (M1). */
async function touch(tx: Tx, userId: number, contactId: number, now: Date): Promise<void> {
  await tx.contact.updateMany({ where: { id: contactId, userId }, data: { lastActivityAt: now } });
}

function latestOf(thread: { messages: OutreachMessage[] }, step: number): OutreachMessage | null {
  let best: OutreachMessage | null = null;
  for (const m of thread.messages) {
    if (m.step === step && (!best || m.revision > best.revision)) best = m;
  }
  return best;
}

/** The version you sent: the one you named (it must be of this step), else the newest. */
function pickMessage(
  thread: { messages: OutreachMessage[] },
  step: number,
  messageId: number | undefined,
): OutreachMessage | null {
  if (messageId === undefined) return latestOf(thread, step);
  const named = thread.messages.find((m) => m.id === messageId && m.step === step);
  if (!named) throw notFound();
  return named;
}

/**
 * Text can change on the first message until it is sent, and on the next follow-up while the
 * thread waits for it. Anything else is a bad change.
 */
function assertStepOpen(thread: OutreachThread, step: number): void {
  const open =
    step === 0 ? EDITABLE_STATES.includes(thread.status) : nextFollowUpStep(thread) === step;
  if (!open) throw badChange(thread.status, 'DRAFTED');
}

function followUpStepOrThrow(thread: OutreachThread): number {
  const step = nextFollowUpStep(thread);
  if (step !== null) return step;
  if (thread.followUpCount >= MAX_FOLLOW_UPS) throw followUpLimit();
  throw badChange(thread.status, 'FOLLOW_UP_SENT');
}

function toMessage(m: OutreachMessage): OutreachMessageModel {
  return {
    id: m.id,
    step: m.step,
    revision: m.revision,
    subject: m.subject,
    body: m.body,
    sourceLine: m.sourceLine,
    origin: m.origin,
    removed: Array.isArray(m.removed) ? m.removed.filter((r) => typeof r === 'string') : [],
    createdAt: m.createdAt,
    sentAt: m.sentAt,
  };
}

function toThread(thread: FullThread): OutreachThreadModel {
  const steps = [...new Set(thread.messages.map((m) => m.step))].sort((a, b) => a - b);
  const actions: OutreachAction[] = [];
  const nextStep = nextFollowUpStep(thread);
  const editable = EDITABLE_STATES.includes(thread.status);
  if (editable || (nextStep !== null && latestOf(thread, nextStep))) {
    actions.push(OutreachAction.EDIT, OutreachAction.REGENERATE);
  }
  if (canPlanFollowUp(thread)) actions.push(OutreachAction.SET_FOLLOW_UP);
  if (nextStep !== null) actions.push(OutreachAction.START_FOLLOW_UP);
  if (undoable(thread.events[0])) actions.push(OutreachAction.UNDO);
  return {
    id: thread.id,
    contactId: thread.contactId,
    jobId: thread.jobId,
    purpose: thread.purpose,
    channel: thread.channel,
    status: thread.status,
    language: thread.language,
    relationNote: thread.relationNote,
    followUpAt: thread.followUpAt,
    followUpCount: thread.followUpCount,
    sentAt: thread.sentAt,
    repliedAt: thread.repliedAt,
    createdAt: thread.createdAt,
    steps: steps.flatMap((step) => {
      const latest = latestOf(thread, step);
      return latest
        ? [
            {
              step,
              latest: toMessage(latest),
              revisions: thread.messages.filter((m) => m.step === step).length,
            },
          ]
        : [];
    }),
    events: thread.events.map((e) => ({
      id: e.id,
      type: e.type,
      at: e.at,
      status: dataOf(e).status ?? null,
    })),
    allowedStatuses: allowedStatuses(thread),
    allowedActions: actions,
    replyHint: null,
    noResponseHint: false,
  };
}

function notFound() {
  return apiError(NotFoundException, 'OUTREACH_NOT_FOUND', 'This message is not yours');
}

function followUpLimit() {
  return apiError(BadRequestException, 'FOLLOW_UP_LIMIT', `At most ${MAX_FOLLOW_UPS} follow-ups`, {
    max: MAX_FOLLOW_UPS,
  });
}

function badChange(from: OutreachStatus, to: OutreachStatus) {
  return apiError(
    BadRequestException,
    'OUTREACH_BAD_STATUS_CHANGE',
    `A message that is ${from} cannot become ${to}`,
    { from, to },
  );
}
