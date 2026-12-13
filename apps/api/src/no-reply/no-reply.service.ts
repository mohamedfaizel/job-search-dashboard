import type { OnModuleInit } from '@nestjs/common';
import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { apiError } from '../common/api-error';
import { getErrorMessage } from '../common/errors';
import type { Prisma } from '../generated/prisma/client';
import { ApplicationStatus } from '../generated/prisma/enums';
import type { NotificationData } from '../notifications/notifications.service';
import { NotificationsService } from '../notifications/notifications.service';
import { CronLockService } from '../prisma/cron-lock.service';
import { PrismaService } from '../prisma/prisma.service';
import { SchedulesService } from '../queue/schedules.service';
import { isNoReplyDue, noReplyCutoff } from './no-reply';

/** Bell: applications that moved to No reply by themselves (Undo there). */
export const NO_REPLY_AUTO = 'NO_REPLY_AUTO';
/** The daily check's per-user job with BullMQ. */
export const NO_REPLY_FAN_OUT = 'fan-out:no-reply';
/** The most jobs one bell note lists (and Undo takes back). Older ones move the next day. */
const MAX_PER_RUN = 50;

const dayOf = (date: Date) => date.toISOString().slice(0, 10);

/**
 * Quiet clean-up: an application with no news for 30 days moves from Applied to No reply by
 * itself, so the tracker shows only live applications. The bell says which ones, with Undo.
 * On for everyone until they turn it off (Settings › Notifications).
 */
@Injectable()
export class NoReplyService implements OnModuleInit {
  private readonly logger = new Logger(NoReplyService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly locks: CronLockService,
    private readonly bell: NotificationsService,
    private readonly schedules: SchedulesService,
  ) {}

  /** With BullMQ the daily check runs one small job per user. */
  onModuleInit(): void {
    this.schedules.fanOut({
      cron: `${NoReplyService.name}.${this.daily.name}`,
      kind: NO_REPLY_FAN_OUT,
      users: () => this.dueUsers(new Date()),
      run: async (userId) => {
        await this.moveUser(userId, new Date());
      },
    });
  }

  /** Every morning at 08:15, in one process only. SCHEDULER_ENABLED=false stops it. */
  @Cron('15 8 * * *')
  async daily(): Promise<void> {
    if (process.env['SCHEDULER_ENABLED'] === 'false') return;
    await this.locks.runExclusive('no-reply', async () => {
      const moved = await this.sweep(new Date());
      if (moved > 0) this.logger.log(`No reply: ${moved} applications moved`);
    });
  }

  /** Moves every user's waiting applications. Returns how many moved in all. */
  async sweep(now: Date): Promise<number> {
    let moved = 0;
    for (const userId of await this.dueUsers(now)) {
      try {
        moved += await this.moveUser(userId, now);
      } catch (error) {
        this.logger.warn(`No reply for user ${userId} failed: ${getErrorMessage(error)}`);
      }
    }
    return moved;
  }

  /** Users with an Applied job older than the cutoff who did not turn this off. */
  async dueUsers(now: Date): Promise<number[]> {
    const rows = await this.prisma.application.findMany({
      where: {
        status: ApplicationStatus.APPLIED,
        statusChangedAt: { lte: noReplyCutoff(now) },
        user: { OR: [{ profile: null }, { profile: { autoNoReply: true } }] },
      },
      distinct: ['userId'],
      select: { userId: true },
      orderBy: { userId: 'asc' },
    });
    return rows.map((row) => row.userId);
  }

  /**
   * Moves one user's due applications and says so in the bell. Safe to run twice: each move
   * only happens while the job is still Applied with the same date, and the note has one key a
   * day, so a second run finds nothing more to do.
   */
  async moveUser(userId: number, now: Date): Promise<number> {
    if (!(await this.isOn(userId))) return 0;
    const candidates = await this.prisma.application.findMany({
      where: {
        userId,
        status: ApplicationStatus.APPLIED,
        statusChangedAt: { lte: noReplyCutoff(now) },
      },
      orderBy: { statusChangedAt: 'asc' },
      take: MAX_PER_RUN,
      select: {
        jobId: true,
        status: true,
        statusChangedAt: true,
        followedUpAt: true,
        job: { select: { title: true, company: { select: { name: true } } } },
      },
    });
    const due = candidates.filter((app) => isNoReplyDue(app, now));
    const moved: typeof due = [];
    for (const app of due) {
      const done = await this.prisma.$transaction(async (tx) => {
        const { count } = await tx.application.updateMany({
          where: {
            userId,
            jobId: app.jobId,
            status: ApplicationStatus.APPLIED,
            statusChangedAt: app.statusChangedAt,
          },
          data: { status: ApplicationStatus.NO_REPLY, statusChangedAt: now },
        });
        if (count === 0) return false;
        await tx.applicationEvent.create({
          data: { userId, jobId: app.jobId, status: ApplicationStatus.NO_REPLY, at: now },
        });
        return true;
      });
      if (done) moved.push(app);
    }
    if (moved.length === 0) return 0;
    const data: NotificationData = {
      searchName: '',
      count: moved.length,
      fitMin: 0,
      jobs: moved.map((app) => ({
        id: app.jobId,
        title: app.job.title,
        company: app.job.company.name,
        fit: 0,
        status: ApplicationStatus.NO_REPLY,
      })),
    };
    // A second run on the same day moves nothing (the jobs are No reply now), so one key a day.
    await this.bell.push(userId, NO_REPLY_AUTO, data, `no-reply:${userId}:${dayOf(now)}`);
    return moved.length;
  }

  /** Undo in the bell: each job goes back to Applied, unless you moved it since. */
  async undo(userId: number, notificationId: number, now = new Date()): Promise<boolean> {
    const row = await this.prisma.notification.findFirst({
      where: { id: notificationId, userId, kind: NO_REPLY_AUTO },
    });
    if (!row) {
      throw apiError(NotFoundException, 'NOTIFICATION_NOT_FOUND', 'Notification not found', {
        id: notificationId,
      });
    }
    const data = (row.data ?? {}) as Partial<NotificationData>;
    if (data.undone) return true;
    const jobIds = (data.jobs ?? []).map((job) => job.id);
    await this.prisma.$transaction(async (tx) => {
      for (const jobId of jobIds) {
        // Back to Applied with a fresh date, so it gets another 30 days before it moves again.
        const { count } = await tx.application.updateMany({
          where: { userId, jobId, status: ApplicationStatus.NO_REPLY },
          data: { status: ApplicationStatus.APPLIED, statusChangedAt: now },
        });
        if (count > 0) {
          await tx.applicationEvent.create({
            data: { userId, jobId, status: ApplicationStatus.APPLIED, at: now },
          });
        }
      }
      await tx.notification.update({
        where: { id: row.id },
        data: { data: { ...data, undone: true } as unknown as Prisma.InputJsonValue },
      });
    });
    return true;
  }

  /** Settings › Notifications: move quiet applications to No reply by themselves, or not. */
  async setOn(userId: number, on: boolean): Promise<boolean> {
    await this.prisma.profile.upsert({
      where: { userId },
      create: { userId, autoNoReply: on },
      update: { autoNoReply: on },
      select: { userId: true },
    });
    return on;
  }

  private async isOn(userId: number): Promise<boolean> {
    const profile = await this.prisma.profile.findUnique({
      where: { userId },
      select: { autoNoReply: true },
    });
    return profile?.autoNoReply ?? true;
  }
}
