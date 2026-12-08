import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import type { Prisma } from '../generated/prisma/client';
import { NotificationsService } from '../notifications/notifications.service';
import { CronLockService } from '../prisma/cron-lock.service';
import { PrismaService } from '../prisma/prisma.service';
import { SchedulesService } from '../queue/schedules.service';
import {
  forgetBefore,
  JobRemovalService,
  skippedDueWhere,
  untouchedDueWhere,
} from './job-removal.service';

/** The nightly clean-up's per-user job with BullMQ. */
export const JOB_CLEANUP_FAN_OUT = 'fan-out:job-cleanup';
/** Bell notes: the first warning, and what a run removed. */
export const JOB_CLEANUP_SOON = 'JOB_CLEANUP_SOON';
export const JOB_CLEANUP_DONE = 'JOB_CLEANUP_DONE';

const HOUR_MS = 60 * 60 * 1000;
/**
 * The first clean-up waits two nights after the bell warned. A little under 48 hours, so the
 * run two nights later counts even if it starts a few minutes earlier than the warning did.
 */
export const WARN_WAIT_MS = 44 * HOUR_MS;
/** A run less than this after the last one is the same night's run again. */
const REPEAT_MS = 12 * HOUR_MS;
/** One user's run deletes at most this many rounds of 500, so it always ends. */
const MAX_ROUNDS = 20;

/**
 * Every night at 3:00: takes old untouched job ads off each user's list (after their "Remove
 * untouched jobs after" days) and deletes old skipped jobs. The very first time it only warns
 * in the bell; it deletes from two nights later on. Safe to run twice: a second run finds
 * nothing due.
 */
@Injectable()
export class JobCleanupService implements OnModuleInit {
  private readonly logger = new Logger(JobCleanupService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly locks: CronLockService,
    private readonly removal: JobRemovalService,
    private readonly notifications: NotificationsService,
    private readonly schedules: SchedulesService,
  ) {}

  /** With BullMQ the nightly run is one small job per user. */
  onModuleInit(): void {
    this.schedules.fanOut({
      cron: `${JobCleanupService.name}.${this.nightly.name}`,
      kind: JOB_CLEANUP_FAN_OUT,
      users: () => this.users(),
      run: async (userId) => {
        await this.cleanUser(userId);
      },
    });
  }

  @Cron('0 3 * * *')
  async nightly(): Promise<void> {
    try {
      await this.locks.runExclusive('job-cleanup', async () => {
        for (const userId of await this.users()) {
          try {
            await this.cleanUser(userId);
          } catch (error) {
            this.logger.error(`Job clean-up for user ${userId} failed: ${String(error)}`);
          }
        }
      });
    } catch (error) {
      this.logger.error(`Nightly job clean-up failed: ${String(error)}`);
    }
  }

  /** Everyone with either clean-up switched on. */
  private async users(): Promise<number[]> {
    const users = await this.prisma.user.findMany({
      where: { OR: [{ jobCleanupDays: { not: null } }, { skippedCleanupDays: { not: null } }] },
      select: { id: true },
      orderBy: { id: 'asc' },
    });
    return users.map((user) => user.id);
  }

  /** One user's clean-up. Returns how many jobs it deleted. */
  async cleanUser(userId: number, now = new Date()): Promise<number> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        jobCleanupDays: true,
        skippedCleanupDays: true,
        jobCleanupWarnedAt: true,
        jobCleanupLastAt: true,
      },
    });
    if (!user) return 0;
    // Deleted jobs from more than 90 days ago are forgotten, so searches may bring them back.
    await this.prisma.removedJob.deleteMany({
      where: { userId, removedAt: { lte: forgetBefore(now.getTime()) } },
    });

    let removed = 0;
    // Skipped jobs have been deleted after their days since before this run existed: no warning.
    if (user.skippedCleanupDays) {
      removed += await this.removeAll(
        userId,
        skippedDueWhere(userId, user.skippedCleanupDays, now),
      );
    }
    if (user.jobCleanupDays) {
      const where = untouchedDueWhere(userId, user.jobCleanupDays, now);
      const warnedAt = user.jobCleanupWarnedAt;
      if (warnedAt === null) {
        await this.warn(userId, where, now);
      } else if (now.getTime() - warnedAt.getTime() >= WARN_WAIT_MS) {
        removed += await this.removeAll(userId, where);
      }
    }

    // A repeated run the same night finds nothing; it must not overwrite the first run's count.
    const ranTonight =
      user.jobCleanupLastAt !== null && now.getTime() - user.jobCleanupLastAt.getTime() < REPEAT_MS;
    if (removed > 0 || !ranTonight) {
      await this.prisma.user.update({
        where: { id: userId },
        data: { jobCleanupLastAt: now, jobCleanupLastCount: removed },
      });
    }
    if (removed > 0) {
      await this.notifications.push(
        userId,
        JOB_CLEANUP_DONE,
        { searchName: '', count: removed, fitMin: 0, jobs: [] },
        `job-cleanup:${userId}:${now.toISOString().slice(0, 10)}`,
      );
    }
    return removed;
  }

  /** The first time jobs are due: a bell note with the count, and nothing deleted yet. */
  private async warn(userId: number, where: Prisma.JobWhereInput, now: Date): Promise<void> {
    const count = await this.prisma.job.count({ where });
    if (count === 0) return;
    await this.notifications.push(
      userId,
      JOB_CLEANUP_SOON,
      { searchName: '', count, fitMin: 0, jobs: [] },
      `job-cleanup-soon:${userId}`,
    );
    await this.prisma.user.update({ where: { id: userId }, data: { jobCleanupWarnedAt: now } });
  }

  /** Deletes every due job, 500 at a time. */
  private async removeAll(userId: number, where: Prisma.JobWhereInput): Promise<number> {
    let removed = 0;
    for (let round = 0; round < MAX_ROUNDS; round++) {
      const ids = await this.removal.dueIds(where);
      if (ids.length === 0) break;
      const done = await this.removal.remove(userId, ids);
      removed += done;
      if (done === 0) break;
    }
    return removed;
  }
}
