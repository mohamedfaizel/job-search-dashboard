import type { OnModuleInit } from '@nestjs/common';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { apiError } from '../../common/api-error';
import type { BackgroundJob, GmailAccount, Prisma } from '../../generated/prisma/client';
import { AccessRevokedError, GmailClient, SendError } from '../../gmail/gmail.client';
import { decryptToken, tokenKey } from '../../gmail/token-crypto';
import { ownerOf } from '../../outbox/job-owner';
import { JobRunnerService } from '../../outbox/job-runner.service';
import { OutboxService } from '../../outbox/outbox.service';
import { PrismaService } from '../../prisma/prisma.service';
import { ANY_COMPANY, BlockKeys } from '../block-keys.service';
import { PeopleService } from '../people.service';
import type {
  ApproveSendInput,
  GmailSendingModel,
  SendAttemptModel,
  UnknownAction,
} from './gmail-send.model';
import { buildMime, newMailId, textHash } from './mime';
import { addDays, applyStatus, FOLLOW_UP_DAYS } from './outreach-rules';
import { OutreachThreadService } from './outreach-thread.service';
import { stateOf } from './thread-events';

export const GMAIL_SEND_JOB = 'gmail-send';
/** G3: at most 20 mails a day per user, at least 2 minutes apart. */
export const SEND_DAILY_LIMIT = 20;
export const SEND_GAP_MS = 2 * 60_000;
/** G3: an approval older than this sends nothing; approve again. */
export const APPROVAL_MAX_AGE_MS = 24 * 60 * 60_000;
/** Characters that could add a name, a list or a line break (extra recipients by a trick). */
const NOT_IN_ADDRESS = /[\s,;<>"]/;

/**
 * One plain address: one @, something before it, and a dot inside the part after it. Checked
 * without a backtracking pattern so a long odd address can't slow the server down.
 */
export function isPlainEmail(value: string): boolean {
  if (NOT_IN_ADDRESS.test(value)) return false;
  const at = value.indexOf('@');
  if (at < 1 || at !== value.lastIndexOf('@')) return false;
  const domain = value.slice(at + 1);
  const dot = domain.lastIndexOf('.');
  return dot > 0 && dot < domain.length - 1;
}

const ATTEMPT_FIELDS = {
  id: true,
  threadId: true,
  messageId: true,
  accountId: true,
  toAddress: true,
  status: true,
  errorCode: true,
  tries: true,
  approvedAt: true,
  sentAt: true,
} as const;

/** The message version with everything the checks need. */
const MESSAGE_INCLUDE = {
  thread: {
    include: {
      contact: { select: { email: true, nameKey: true, companyId: true } },
      messages: { select: { step: true, revision: true, sentAt: true } },
    },
  },
} satisfies Prisma.OutreachMessageInclude;
type CheckedMessage = Prisma.OutreachMessageGetPayload<{ include: typeof MESSAGE_INCLUDE }>;

const TooMany = class extends HttpException {
  constructor(body: object) {
    super(body, HttpStatus.TOO_MANY_REQUESTS);
  }
};

export function startOfUtcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

/**
 * Sending approved outreach emails with Gmail (design v4, G1-G3). Off by default. Nothing is sent
 * without you approving that exact version, and one approval sends at most once: the attempt
 * turns SENDING before the Gmail call, and a job that finds SENDING never calls Gmail again.
 */
@Injectable()
export class GmailSendService implements OnModuleInit {
  private readonly logger = new Logger(GmailSendService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly runner: JobRunnerService,
    private readonly people: PeopleService,
    private readonly threads: OutreachThreadService,
    private readonly keys: BlockKeys,
    private readonly client: GmailClient,
    private readonly config: ConfigService,
  ) {}

  onModuleInit(): void {
    this.runner.register(GMAIL_SEND_JOB, {
      run: async (job) => {
        await this.run(job);
        return undefined;
      },
      onDead: (job) => this.gaveUp(job),
    });
  }

  async sending(userId: number, now = new Date()): Promise<GmailSendingModel> {
    const enabled = await this.people.gmailSendEnabledFor(userId);
    const used = await this.usedToday(userId, now);
    return {
      enabled,
      dailyLimit: SEND_DAILY_LIMIT,
      leftToday: Math.max(0, SEND_DAILY_LIMIT - used),
    };
  }

  /** Your send attempts in one thread, newest first. */
  async attempts(userId: number, threadId: number): Promise<SendAttemptModel[]> {
    await this.people.assertOutreachEnabled(userId);
    return this.prisma.outreachSendAttempt.findMany({
      where: { userId, threadId },
      orderBy: { id: 'desc' },
      select: ATTEMPT_FIELDS,
    });
  }

  /**
   * ✓ Send: you checked this exact version. Every check runs now and again just before sending.
   * Approving the same version twice gives the same attempt (one send at most).
   */
  async approve(
    userId: number,
    input: ApproveSendInput,
    now = new Date(),
  ): Promise<SendAttemptModel> {
    await this.assertSendEnabled(userId);
    const message = await this.loadMessage(userId, input.messageId);
    const existing = await this.prisma.outreachSendAttempt.findUnique({
      where: { messageId: message.id },
      select: ATTEMPT_FIELDS,
    });
    if (existing && existing.status !== 'FAILED') return existing;
    const account = await this.sendAccount(userId, input.accountId);
    const to = await this.checkMessage(userId, message, now);
    await this.checkDaily(userId, now);
    const hash = textHash({
      to,
      subject: message.subject,
      body: message.body,
      sourceLine: message.sourceLine,
    });
    const fields = {
      accountId: account.id,
      toAddress: to,
      textHash: hash,
      mailId: newMailId(account.email),
      status: 'QUEUED' as const,
      errorCode: null,
      approvedAt: now,
      sendingAt: null,
    };
    const attempt = await this.prisma.$transaction(async (tx) => {
      const saved = existing
        ? await tx.outreachSendAttempt.update({
            where: { id: existing.id },
            data: { ...fields, tries: { increment: 1 } },
            select: ATTEMPT_FIELDS,
          })
        : await tx.outreachSendAttempt.create({
            data: { ...fields, userId, threadId: message.threadId, messageId: message.id },
            select: ATTEMPT_FIELDS,
          });
      await this.enqueue(tx, userId, saved, now);
      return saved;
    });
    this.outbox.nudge();
    return attempt;
  }

  /** Unknown: ✓ "It was sent" marks it sent; "Send again" approves it once more (G2). */
  async resolve(
    userId: number,
    attemptId: number,
    action: UnknownAction,
    now = new Date(),
  ): Promise<SendAttemptModel> {
    await this.people.assertOutreachEnabled(userId);
    const attempt = await this.prisma.outreachSendAttempt.findFirst({
      where: { id: attemptId, userId },
      include: { message: { include: MESSAGE_INCLUDE } },
    });
    if (!attempt) throw notFound();
    if (attempt.status !== 'UNKNOWN') {
      throw apiError(ConflictException, 'SEND_NOT_UNKNOWN', 'This send is not waiting for you');
    }
    if (action === 'WAS_SENT') {
      await this.markSent(attempt.id, userId, attempt.messageId, null, now);
    } else {
      await this.assertSendEnabled(userId);
      const account = await this.sendAccount(userId, attempt.accountId);
      const to = await this.checkMessage(userId, attempt.message, now);
      await this.checkDaily(userId, now);
      const { message } = attempt;
      await this.prisma.$transaction(async (tx) => {
        const saved = await tx.outreachSendAttempt.update({
          where: { id: attempt.id },
          data: {
            status: 'QUEUED',
            toAddress: to,
            textHash: textHash({
              to,
              subject: message.subject,
              body: message.body,
              sourceLine: message.sourceLine,
            }),
            mailId: newMailId(account.email),
            approvedAt: now,
            sendingAt: null,
            errorCode: null,
            tries: { increment: 1 },
          },
          select: ATTEMPT_FIELDS,
        });
        await this.enqueue(tx, userId, saved, now);
      });
      this.outbox.nudge();
    }
    return this.prisma.outreachSendAttempt.findUniqueOrThrow({
      where: { id: attempt.id },
      select: ATTEMPT_FIELDS,
    });
  }

  /**
   * The job on the email queue. Safe to repeat: SENT does only the bookkeeping, SENDING means a
   * call may have happened, so it becomes UNKNOWN and Gmail is never called again for it.
   */
  async run(job: BackgroundJob, now = new Date()): Promise<void> {
    const userId = ownerOf(job);
    const attemptId = Number((job.payload as { attemptId?: unknown }).attemptId);
    const attempt = await this.prisma.outreachSendAttempt.findFirst({
      where: { id: attemptId, userId },
      include: { account: true, message: { include: MESSAGE_INCLUDE } },
    });
    // Deleted with the person, the thread or the Gmail address: nothing to send.
    if (!attempt) return;
    if (attempt.status === 'SENT') {
      await this.threads.recordSent(userId, attempt.messageId, attempt.sentAt ?? now);
      return;
    }
    if (attempt.status === 'SENDING') {
      await this.toUnknown(attempt.id, attempt.account, attempt.mailId, userId, attempt.messageId);
      return;
    }
    if (attempt.status !== 'QUEUED') return;

    const problem = await this.lastChecks(userId, attempt, now);
    if (problem) {
      await this.fail(attempt.id, problem);
      return;
    }
    let access: string;
    try {
      access = await this.client.accessToken(this.plain(attempt.account.sendToken ?? ''));
    } catch (error) {
      if (!(error instanceof AccessRevokedError)) throw error;
      // You took sending back at Google: nothing was sent, and the app stops offering it.
      await this.prisma.gmailAccount.update({
        where: { id: attempt.accountId },
        data: { sendToken: null, sendGrantedAt: null },
      });
      await this.fail(attempt.id, 'GMAIL_SEND_REVOKED');
      return;
    }
    const claimed = await this.claim(attempt.id, userId, now);
    if (claimed === 'DAILY') {
      await this.fail(attempt.id, 'SEND_DAILY_LIMIT');
      return;
    }
    // Too soon after your last mail: the job tries again later, still QUEUED.
    if (claimed === 'TOO_SOON')
      throw new Error('SEND_TOO_SOON: under 2 minutes since the last mail');
    if (claimed === 'TAKEN') return;

    const raw = buildMime(
      {
        from: attempt.account.email,
        to: attempt.toAddress,
        subject: attempt.message.subject,
        body: attempt.message.body,
        sourceLine: attempt.message.sourceLine,
      },
      attempt.mailId,
      now,
    );
    try {
      const gmailId = await this.client.sendMail(access, raw);
      await this.markSent(attempt.id, userId, attempt.messageId, gmailId, now);
    } catch (error) {
      if (error instanceof SendError && error.refused) {
        await this.fail(attempt.id, 'GMAIL_REFUSED', 'SENDING');
        return;
      }
      this.logger.warn(`Send ${String(attempt.id)} result unknown: ${String(error)}`);
      await this.toUnknown(attempt.id, attempt.account, attempt.mailId, userId, attempt.messageId);
    }
  }

  /** Given up (tried too often, for example always too soon after another mail): nothing sent. */
  async gaveUp(job: BackgroundJob): Promise<void> {
    const attemptId = Number((job.payload as { attemptId?: unknown }).attemptId);
    await this.prisma.outreachSendAttempt.updateMany({
      where: { id: attemptId, status: 'QUEUED' },
      data: { status: 'FAILED', errorCode: 'SEND_GAVE_UP' },
    });
  }

  /** The checks again, just before sending (G3). Returns an error code, or null when all pass. */
  private async lastChecks(
    userId: number,
    attempt: {
      approvedAt: Date;
      toAddress: string;
      textHash: string;
      account: GmailAccount;
      message: CheckedMessage;
    },
    now: Date,
  ): Promise<string | null> {
    if (!(await this.people.gmailSendEnabledFor(userId))) return 'GMAIL_SEND_OFF';
    if (!attempt.account.sendToken) return 'GMAIL_SEND_NOT_ALLOWED';
    if (now.getTime() - attempt.approvedAt.getTime() > APPROVAL_MAX_AGE_MS)
      return 'SEND_APPROVAL_OLD';
    const { message } = attempt;
    const contact = message.thread.contact;
    if (!contact.email || contact.email.trim().toLowerCase() !== attempt.toAddress) {
      return 'SEND_ADDRESS_CHANGED';
    }
    const hash = textHash({
      to: attempt.toAddress,
      subject: message.subject,
      body: message.body,
      sourceLine: message.sourceLine,
    });
    if (hash !== attempt.textHash) return 'SEND_TEXT_CHANGED';
    if (await this.blocked(userId, contact)) return 'CONTACT_BLOCKED';
    return null;
  }

  /**
   * QUEUED -> SENDING, one mail at a time per user, at least 2 minutes after the last one, and
   * at most 20 a day. TAKEN = another run already moved it on.
   */
  private async claim(
    attemptId: number,
    userId: number,
    now: Date,
  ): Promise<'CLAIMED' | 'TAKEN' | 'TOO_SOON' | 'DAILY'> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`jsh:gmail-send:${String(userId)}`}))`;
      const last = await tx.outreachSendAttempt.findFirst({
        where: { userId, id: { not: attemptId }, sendingAt: { not: null } },
        orderBy: { sendingAt: 'desc' },
        select: { sendingAt: true },
      });
      if (last?.sendingAt && now.getTime() - last.sendingAt.getTime() < SEND_GAP_MS) {
        return 'TOO_SOON';
      }
      const used = await tx.outreachSendAttempt.count({
        where: { userId, id: { not: attemptId }, sendingAt: { gte: startOfUtcDay(now) } },
      });
      if (used >= SEND_DAILY_LIMIT) return 'DAILY';
      const { count } = await tx.outreachSendAttempt.updateMany({
        where: { id: attemptId, status: 'QUEUED' },
        data: { status: 'SENDING', sendingAt: now },
      });
      return count === 1 ? 'CLAIMED' : 'TAKEN';
    });
  }

  private async markSent(
    attemptId: number,
    userId: number,
    messageId: number,
    gmailId: string | null,
    now: Date,
  ): Promise<void> {
    await this.prisma.outreachSendAttempt.update({
      where: { id: attemptId },
      data: { status: 'SENT', gmailId, sentAt: now, errorCode: null },
    });
    await this.threads.recordSent(userId, messageId, now);
  }

  /** Unknown: look in Sent for our Message-ID when reading is connected; else you decide. */
  private async toUnknown(
    attemptId: number,
    account: GmailAccount,
    mailId: string,
    userId: number,
    messageId: number,
  ): Promise<void> {
    await this.prisma.outreachSendAttempt.update({
      where: { id: attemptId },
      data: { status: 'UNKNOWN' },
    });
    try {
      const access = await this.client.accessToken(this.plain(account.refreshToken));
      const gmailId = await this.client.findSent(access, mailId);
      if (gmailId) await this.markSent(attemptId, userId, messageId, gmailId, new Date());
    } catch (error) {
      this.logger.warn(`Looking in Sent for send ${String(attemptId)} failed: ${String(error)}`);
    }
  }

  /** Nothing was sent: QUEUED (a check failed) or SENDING (Gmail answered with a refusal). */
  private async fail(
    attemptId: number,
    code: string,
    from: 'QUEUED' | 'SENDING' = 'QUEUED',
  ): Promise<void> {
    await this.prisma.outreachSendAttempt.updateMany({
      where: { id: attemptId, status: from },
      data: { status: 'FAILED', errorCode: code },
    });
  }

  private async enqueue(
    tx: Prisma.TransactionClient,
    userId: number,
    attempt: { id: number; tries: number },
    now: Date,
  ): Promise<void> {
    const last = await tx.outreachSendAttempt.findFirst({
      where: { userId, id: { not: attempt.id }, sendingAt: { not: null } },
      orderBy: { sendingAt: 'desc' },
      select: { sendingAt: true },
    });
    const earliest = last?.sendingAt ? last.sendingAt.getTime() + SEND_GAP_MS : 0;
    await this.outbox.enqueue(
      {
        kind: GMAIL_SEND_JOB,
        userId,
        payload: { attemptId: attempt.id },
        dedupeKey: `${GMAIL_SEND_JOB}:${String(attempt.id)}:${String(attempt.tries)}`,
        runAt: new Date(Math.max(now.getTime(), earliest)),
        // A thrown "too soon" tries again later; the Gmail call itself is never repeated.
        maxAttempts: 5,
      },
      tx,
    );
  }

  private async assertSendEnabled(userId: number): Promise<void> {
    await this.people.assertOutreachEnabled(userId);
    if (!(await this.people.gmailSendEnabledFor(userId))) {
      throw apiError(ForbiddenException, 'GMAIL_SEND_OFF', 'Sending with Gmail is not on for you');
    }
  }

  private async loadMessage(userId: number, messageId: number): Promise<CheckedMessage> {
    const message = await this.prisma.outreachMessage.findFirst({
      where: { id: messageId, userId },
      include: MESSAGE_INCLUDE,
    });
    if (!message) throw notFound();
    return message;
  }

  /** A Gmail address of yours with sending allowed. */
  private async sendAccount(userId: number, accountId: number): Promise<GmailAccount> {
    const account = await this.prisma.gmailAccount.findFirst({ where: { id: accountId, userId } });
    if (!account?.sendToken) {
      throw apiError(
        ForbiddenException,
        'GMAIL_SEND_NOT_ALLOWED',
        'Allow sending for this Gmail address first',
      );
    }
    return account;
  }

  /** The checks at approval (G3). Returns the address to send to. */
  private async checkMessage(userId: number, message: CheckedMessage, now: Date): Promise<string> {
    const { thread } = message;
    if (thread.channel !== 'EMAIL') {
      throw apiError(BadRequestException, 'SEND_NOT_EMAIL', 'Only email messages can be sent');
    }
    const newest = Math.max(
      ...thread.messages.filter((m) => m.step === message.step).map((m) => m.revision),
    );
    if (message.revision !== newest) {
      throw apiError(BadRequestException, 'SEND_OLD_VERSION', 'Send the newest version');
    }
    const to = thread.contact.email?.trim().toLowerCase() ?? '';
    if (!isPlainEmail(to)) {
      throw apiError(BadRequestException, 'CONTACT_NO_EMAIL', 'This person has no email address');
    }
    if (await this.blocked(userId, thread.contact)) {
      throw apiError(BadRequestException, 'CONTACT_BLOCKED', 'This person is on your list');
    }
    const status = message.step === 0 ? 'SENT' : 'FOLLOW_UP_SENT';
    const next = applyStatus(stateOf(thread), status, now);
    const step = message.step === 0 ? 0 : thread.followUpCount + 1;
    if (!next || message.step !== step) {
      throw apiError(BadRequestException, 'SEND_NOT_ALLOWED', 'This message cannot be sent now');
    }
    if (message.step > 0) {
      const lastSent = Math.max(
        ...thread.messages.map((m) => m.sentAt?.getTime() ?? 0),
        thread.sentAt?.getTime() ?? 0,
      );
      if (now < addDays(new Date(lastSent), FOLLOW_UP_DAYS)) {
        throw apiError(
          BadRequestException,
          'SEND_TOO_EARLY',
          'Follow up 7 days after the last mail',
          {
            days: FOLLOW_UP_DAYS,
          },
        );
      }
    }
    return to;
  }

  private async checkDaily(userId: number, now: Date): Promise<void> {
    if ((await this.usedToday(userId, now)) >= SEND_DAILY_LIMIT) {
      throw apiError(TooMany, 'SEND_DAILY_LIMIT', `At most ${SEND_DAILY_LIMIT} mails a day`, {
        limit: SEND_DAILY_LIMIT,
      });
    }
  }

  /** Mails started today plus those waiting in the queue. */
  private usedToday(userId: number, now: Date): Promise<number> {
    return this.prisma.outreachSendAttempt.count({
      where: {
        userId,
        OR: [{ sendingAt: { gte: startOfUtcDay(now) } }, { status: 'QUEUED' }],
      },
    });
  }

  /** On your "do not contact" list, by email or by name (G3). */
  private async blocked(
    userId: number,
    contact: { email: string | null; nameKey: string; companyId: number | null },
  ): Promise<boolean> {
    const companies: (number | typeof ANY_COMPANY)[] =
      contact.companyId === null ? [ANY_COMPANY] : [contact.companyId, ANY_COMPANY];
    const count = await this.prisma.contactSuppression.count({
      where: { userId, keyHash: { in: this.keys.forLookup(contact, companies) } },
    });
    return count > 0;
  }

  private plain(stored: string): string {
    return decryptToken(stored, tokenKey(this.config));
  }
}

function notFound() {
  return apiError(NotFoundException, 'OUTREACH_NOT_FOUND', 'This message is not yours');
}
