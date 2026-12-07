import type { OnModuleInit } from '@nestjs/common';
import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import type { BackgroundJob, Prisma } from '../../generated/prisma/client';
import { NotificationsService } from '../../notifications/notifications.service';
import { ownerOf } from '../../outbox/job-owner';
import { JobRunnerService } from '../../outbox/job-runner.service';
import { OutboxService } from '../../outbox/outbox.service';
import type { EnqueueInput, JobResult } from '../../outbox/outbox.types';
import { CronLockService } from '../../prisma/cron-lock.service';
import { PrismaService } from '../../prisma/prisma.service';
import { PeopleService } from '../people.service';
import { addDays, SENT_STATES } from './outreach-rules';

export const FOLLOW_UP_JOB = 'outreach-follow-up';
/** The app suggests "No response" this long after the last message you sent (D3). */
export const NO_RESPONSE_DAYS = 14;
const SWEEP_BATCH = 500;

/** One "No response?" hint per thread and follow-up step. */
export function noResponseKey(threadId: number, followUpCount: number): string {
  return `outreach-no-response:${threadId}:${followUpCount}`;
}

/** The reminder job for this thread and date. A changed date is a new job (spec 11.1). */
export function followUpJob(thread: {
  id: number;
  userId: number;
  followUpAt: Date;
}): EnqueueInput {
  const ms = thread.followUpAt.getTime();
  return {
    kind: FOLLOW_UP_JOB,
    userId: thread.userId,
    payload: { threadId: thread.id, followUpAt: thread.followUpAt.toISOString() },
    dedupeKey: `${FOLLOW_UP_JOB}:${thread.id}:${ms}`,
    runAt: thread.followUpAt,
    maxAttempts: 5,
    // Follow-ups come after jobs someone is waiting for.
    priority: 5,
  };
}

/**
 * Follow-up reminders (Phase 2.3). Nothing is ever sent to anyone: when a reminder's date comes,
 * the thread shows "Follow-up due" and your bell gets a note. A daily sweep catches a missed
 * date and suggests "No response" 14 days after your last message, which you confirm (D3).
 * Bell notes hold only the thread's id, never the person's name, so a "Do not contact" leaves
 * nothing of them behind.
 */
@Injectable()
export class FollowUpService implements OnModuleInit {
  private readonly logger = new Logger(FollowUpService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly runner: JobRunnerService,
    private readonly locks: CronLockService,
    private readonly people: PeopleService,
    private readonly bell: NotificationsService,
  ) {}

  onModuleInit(): void {
    this.runner.register(FOLLOW_UP_JOB, { run: (job) => this.run(job) });
  }

  /**
   * Queues the reminder inside the caller's transaction (after "Sent", "Follow-up sent", a new
   * date or an undo). Safe to call again: the same thread and date is one job.
   */
  async schedule(
    tx: Prisma.TransactionClient,
    thread: { id: number; userId: number; followUpAt: Date | null },
  ): Promise<void> {
    if (!thread.followUpAt) return;
    await this.outbox.enqueue(followUpJob({ ...thread, followUpAt: thread.followUpAt }), tx);
  }

  /**
   * The reminder: the thread becomes "Follow-up due" if it still waits for this date. Run twice
   * (or late, or after the date changed), it changes nothing more. A thread that is gone is
   * simply done.
   */
  async run(job: BackgroundJob): Promise<JobResult | undefined> {
    const payload = job.payload as { threadId?: unknown; followUpAt?: unknown };
    if (typeof payload.threadId !== 'number' || typeof payload.followUpAt !== 'string') return;
    const threadId = payload.threadId;
    // Only this job's owner's thread: the id in the payload alone is not trusted.
    const userId = ownerOf(job);
    const date = new Date(payload.followUpAt);
    const key = `outreach-due:${threadId}:${date.getTime()}`;
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.outreachThread.updateMany({
        where: {
          id: threadId,
          userId,
          followUpAt: date,
          status: { in: ['SENT', 'FOLLOW_UP_SENT'] },
        },
        data: { status: 'FOLLOW_UP_DUE' },
      });
      if (count === 0) return;
      const thread = await tx.outreachThread.findUniqueOrThrow({
        where: { id: threadId },
        select: { userId: true },
      });
      await tx.outreachEvent.createMany({
        data: [
          {
            threadId,
            userId: thread.userId,
            type: 'FOLLOW_UP_DUE',
            at: date,
            data: { status: 'FOLLOW_UP_DUE' },
            dedupeKey: key,
          },
        ],
        skipDuplicates: true,
      });
    });
    // The note goes out whenever this date made the thread due, also on a run after a crash
    // between the two steps; its dedupe key keeps it to one.
    const due = await this.prisma.outreachThread.findFirst({
      where: { id: threadId, userId, followUpAt: date, status: 'FOLLOW_UP_DUE' },
      select: { userId: true },
    });
    if (due) await this.note(due.userId, 'OUTREACH_FOLLOW_UP', threadId, key);
    return undefined;
  }

  /** Daily at 03:30, in one process only. SCHEDULER_ENABLED=false stops it, like other crons. */
  @Cron('30 3 * * *')
  async dailySweep(): Promise<void> {
    if (process.env['SCHEDULER_ENABLED'] === 'false') return;
    await this.locks.runExclusive('outreach-sweep', async () => {
      const { queued, hints } = await this.sweep(new Date());
      if (queued + hints > 0) {
        this.logger.log(`Outreach sweep: ${queued} reminders queued, ${hints} no-response hints`);
      }
    });
  }

  /**
   * Queues any reminder whose date passed without its job (dedupe makes this safe), and adds a
   * "No response?" hint to threads whose last message went out 14 days ago with no reminder
   * waiting. The status never changes by itself (D3).
   */
  async sweep(now: Date): Promise<{ queued: number; hints: number }> {
    let queued = 0;
    let afterId = 0;
    for (;;) {
      const rows = await this.prisma.outreachThread.findMany({
        where: {
          id: { gt: afterId },
          status: { in: ['SENT', 'FOLLOW_UP_SENT'] },
          followUpAt: { lte: now },
        },
        select: { id: true, userId: true, followUpAt: true },
        orderBy: { id: 'asc' },
        take: SWEEP_BATCH,
      });
      for (const row of rows) {
        if (
          row.followUpAt &&
          (await this.outbox.enqueue(followUpJob({ ...row, followUpAt: row.followUpAt })))
        ) {
          queued += 1;
        }
      }
      if (rows.length < SWEEP_BATCH) break;
      afterId = rows.at(-1)?.id ?? afterId;
    }
    return { queued, hints: await this.noResponseHints(now) };
  }

  private async noResponseHints(now: Date): Promise<number> {
    const before = addDays(now, -NO_RESPONSE_DAYS);
    let hints = 0;
    let afterId = 0;
    for (;;) {
      const rows = await this.prisma.outreachThread.findMany({
        where: {
          id: { gt: afterId },
          status: { in: [...SENT_STATES] },
          // No reminder still to come.
          OR: [{ followUpAt: null }, { followUpAt: { lte: now } }],
        },
        select: {
          id: true,
          userId: true,
          sentAt: true,
          followUpCount: true,
          events: {
            where: { type: { in: ['SENT', 'FOLLOW_UP_SENT'] } },
            orderBy: { at: 'desc' },
            take: 1,
            select: { at: true },
          },
        },
        orderBy: { id: 'asc' },
        take: SWEEP_BATCH,
      });
      for (const row of rows) {
        const last = row.events[0]?.at ?? row.sentAt;
        if (!last || last > before) continue;
        const key = noResponseKey(row.id, row.followUpCount);
        const { count } = await this.prisma.outreachEvent.createMany({
          data: [
            {
              threadId: row.id,
              userId: row.userId,
              type: 'NO_RESPONSE_HINT',
              at: now,
              data: { step: row.followUpCount },
              dedupeKey: key,
            },
          ],
          skipDuplicates: true,
        });
        if (count > 0) hints += 1;
        await this.note(row.userId, 'OUTREACH_NO_RESPONSE', row.id, key);
      }
      if (rows.length < SWEEP_BATCH) break;
      afterId = rows.at(-1)?.id ?? afterId;
    }
    return hints;
  }

  /**
   * One bell note per key, holding only the thread's id (`refId`). When Outreach is off for you
   * the status still moves (it is your data), but no note is shown.
   */
  private async note(userId: number, kind: string, threadId: number, key: string): Promise<void> {
    if (!(await this.people.outreachEnabledFor(userId))) return;
    await this.bell.push(
      userId,
      kind,
      { searchName: '', count: 1, fitMin: 0, jobs: [], refId: threadId },
      key,
    );
  }
}
