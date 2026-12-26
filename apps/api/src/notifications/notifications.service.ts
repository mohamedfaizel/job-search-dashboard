import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { getErrorMessage } from '../common/errors';
import type { Prisma } from '../generated/prisma/client';
import { FitService } from '../insights/fit.service';
import { CronLockService } from '../prisma/cron-lock.service';
import { PrismaService } from '../prisma/prisma.service';
import type {
  AlertSummaryModel,
  BriefingCountsModel,
  NotificationJobModel,
  NotificationModel,
  NotificationsModel,
  WeeklyReportModel,
} from './notification.model';

/** How many notifications the bell list shows. Older ones are deleted. */
export const KEEP = 30;
/** How many jobs a "new matches" notification names. */
export const TOP_JOBS = 3;

export interface NotificationData {
  searchName: string;
  count: number;
  fitMin: number;
  jobs: NotificationJobModel[];
  /** INTERVIEW_SOON: the interview time, as ISO text. */
  at?: string;
  /** KEY_REQUEST: the token request's id, so admins can answer it from the bell. */
  refId?: number;
  /** AUTOPILOT: how many jobs it hid, and how many it left on Job posts. */
  hidden?: number;
  kept?: number;
  /** AUTOPILOT: what it did, so Undo can take it back. */
  queuedIds?: string[];
  hiddenIds?: string[];
  /** AUTOPILOT: you pressed Undo. */
  undone?: boolean;
  /** KITS_READY / KITS_FAILED: kits that could not be written. */
  failed?: number;
  /** KITS_READY: kits whose resume stayed below your `target` score (skills you don't have). */
  belowTarget?: number;
  target?: number;
  /** KITS_READY: kits that used your master resume as it is (it already scored high enough). */
  usedMaster?: number;
  /** KITS_READY: resumes rewritten line by line, changes the fact check blocked, their avg score. */
  rewritten?: number;
  blocked?: number;
  avgScore?: number;
  /** KITS_READY: what the run cost in cents (or pence) of `currency`, and what the cache saved. */
  costCents?: number;
  savedPercent?: number;
  currency?: string;
  /** KITS_READY: kits your backup AI wrote, why it was asked, and your main AI. */
  backupUsed?: number;
  backupReason?: string;
  mainAi?: string;
  /** KITS_READY: the AI that stood in (any AI can be the backup). Older notes have none: Nova. */
  backupAi?: string;
  /** KITS_FAILED (or a run that stopped early): NO_KEY, KEY_REFUSED, NO_RESUME, NONE_WRITTEN. */
  reason?: string;
  /** ALERT_JOBS: how many job alert emails the run read. */
  mails?: number;
  /** MAIL_AUTO: the emails (MailSuggestion ids) whose moves Undo takes back. */
  mailIds?: number[];
  /** BRIEFING: what the morning briefing counted. */
  briefing?: BriefingCountsModel;
  /** WEEKLY_REPORT: what the weekly report counted (no `alerts` before the Alerts line). */
  weekly?: Omit<WeeklyReportModel, 'alerts' | 'tips'> & { alerts?: number; tips?: number };
  /** ALERT_JOBS: the rest of the 8:00 alert summary. */
  alerts?: AlertSummaryModel;
}

/** How long before an interview the bell reminds you. */
export const REMIND_BEFORE_MS = 24 * 60 * 60 * 1000;

function toModel(row: {
  id: number;
  kind: string;
  data: Prisma.JsonValue;
  readAt: Date | null;
  createdAt: Date;
}): NotificationModel {
  const data = (row.data ?? {}) as Partial<NotificationData>;
  return {
    id: row.id,
    kind: row.kind,
    searchName: data.searchName ?? '',
    count: data.count ?? 0,
    fitMin: data.fitMin ?? 0,
    jobs: Array.isArray(data.jobs) ? data.jobs : [],
    at: data.at ? new Date(data.at) : null,
    refId: data.refId ?? null,
    hidden: data.hidden ?? 0,
    kept: data.kept ?? 0,
    mails: data.mails ?? 0,
    undone: data.undone ?? false,
    briefing: data.briefing ?? null,
    weekly: data.weekly
      ? { ...data.weekly, alerts: data.weekly.alerts ?? 0, tips: data.weekly.tips ?? 0 }
      : null,
    alerts: data.alerts ?? null,
    failed: data.failed ?? 0,
    belowTarget: data.belowTarget ?? 0,
    target: data.target ?? null,
    usedMaster: data.usedMaster ?? 0,
    rewritten: data.rewritten ?? 0,
    blocked: data.blocked ?? 0,
    avgScore: data.avgScore ?? null,
    costCents: data.costCents ?? null,
    savedPercent: data.savedPercent ?? 0,
    currency: data.currency ?? null,
    reason: data.reason ?? null,
    backupUsed: data.backupUsed ?? 0,
    backupReason: data.backupReason ?? null,
    mainAi: data.mainAi ?? null,
    backupAi: data.backupAi ?? (data.backupUsed ? 'NOVA' : null),
    readAt: row.readAt,
    createdAt: row.createdAt,
  };
}

/**
 * The bell list: one user's notifications. A scheduled search that imports new jobs tells its
 * owner when some of them fit at least their "match" Fit % (Profile > Notifications).
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly locks: CronLockService,
    private readonly fits: FitService,
  ) {}

  async list(userId: number): Promise<NotificationsModel> {
    const [rows, unread] = await Promise.all([
      this.prisma.notification.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: KEEP,
      }),
      this.prisma.notification.count({ where: { userId, readAt: null } }),
    ]);
    return { items: rows.map(toModel), unread };
  }

  /** Marks all your notifications read. Returns how many were unread. */
  async markAllRead(userId: number): Promise<number> {
    const { count } = await this.prisma.notification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });
    return count;
  }

  /**
   * After a scheduled search put `jobIds` on `userId`'s list, tells them how many fit them.
   * Users who turned it off, have no Fit scores (no resume) or hid the job are skipped.
   * Returns how many notifications it made.
   */
  async newMatches(searchName: string, jobIds: string[], userId: number): Promise<number> {
    if (jobIds.length === 0) return 0;
    const users = await this.prisma.profile.findMany({
      where: { userId, notifyNewMatches: true },
      select: { userId: true, matchFitMin: true },
    });
    let made = 0;
    for (const { userId, matchFitMin } of users) {
      try {
        await this.fits.ensureFresh(userId);
        const matches = await this.prisma.jobFit.findMany({
          where: {
            userId,
            jobId: { in: jobIds },
            score: { gte: matchFitMin },
            estimate: false,
            job: { hiddenBy: { none: { userId } } },
          },
          orderBy: { score: 'desc' },
          select: { score: true, job: { select: { id: true, title: true, company: true } } },
        });
        if (matches.length === 0) continue;
        const data: NotificationData = {
          searchName,
          count: matches.length,
          fitMin: matchFitMin,
          jobs: matches.slice(0, TOP_JOBS).map(({ score, job }) => ({
            id: job.id,
            title: job.title,
            company: job.company.name,
            fit: score,
          })),
        };
        await this.add(userId, 'NEW_MATCHES', data);
        made += 1;
      } catch (error) {
        this.logger.warn(
          `Could not tell user ${String(userId)} about new matches: ${getErrorMessage(error)}`,
        );
      }
    }
    return made;
  }

  /**
   * Reminds you in the bell of each interview within the next day, once per date you set.
   * Returns how many reminders it made. The reminder and its "reminded" mark are saved together,
   * and only while the interview is still unreminded at the time that was read: so a crash, or a
   * second copy of this run, never adds the same reminder twice.
   */
  async interviewReminders(now = new Date()): Promise<number> {
    const due = await this.prisma.application.findMany({
      where: {
        interviewAt: { gt: now, lte: new Date(now.getTime() + REMIND_BEFORE_MS) },
        interviewRemindedAt: null,
      },
      select: {
        userId: true,
        jobId: true,
        interviewAt: true,
        job: { select: { title: true, company: { select: { name: true } } } },
      },
    });
    let made = 0;
    for (const row of due) {
      if (!row.interviewAt) continue;
      try {
        const fit = await this.prisma.jobFit.findUnique({
          where: { userId_jobId: { userId: row.userId, jobId: row.jobId } },
          select: { score: true },
        });
        const data: NotificationData = {
          searchName: '',
          count: 1,
          fitMin: 0,
          jobs: [
            {
              id: row.jobId,
              title: row.job.title,
              company: row.job.company.name,
              fit: fit?.score ?? 0,
            },
          ],
          at: row.interviewAt.toISOString(),
        };
        const interviewAt = row.interviewAt;
        const reminded = await this.prisma.$transaction(async (tx) => {
          const { count } = await tx.application.updateMany({
            where: { userId: row.userId, jobId: row.jobId, interviewAt, interviewRemindedAt: null },
            data: { interviewRemindedAt: now },
          });
          // Someone else reminded it, or the date changed, since it was read.
          if (count === 0) return false;
          await tx.notification.create({
            data: {
              userId: row.userId,
              kind: 'INTERVIEW_SOON',
              data: data as unknown as Prisma.InputJsonValue,
            },
          });
          return true;
        });
        if (!reminded) continue;
        await this.trim(row.userId);
        made += 1;
      } catch (error) {
        this.logger.warn(
          `Could not remind user ${String(row.userId)} of an interview: ${getErrorMessage(error)}`,
        );
      }
    }
    return made;
  }

  /** An admin answered your message: `from` is their name, shown as the bell's "search". */
  async messageReply(userId: number, from: string): Promise<void> {
    await this.add(userId, 'MESSAGE_REPLY', { searchName: from, count: 1, fitMin: 0, jobs: [] });
  }

  @Cron(CronExpression.EVERY_10_MINUTES)
  async remindInterviews(): Promise<void> {
    if (process.env['SCHEDULER_ENABLED'] === 'false') return;
    await this.locks.runExclusive('interview-reminders', () => this.interviewReminders());
  }

  /**
   * Adds one notification to a user's bell list (the Key pool uses it too). With a `dedupeKey`
   * it is added only once, however often this is called (a background job run again).
   */
  push(userId: number, kind: string, data: NotificationData, dedupeKey?: string): Promise<void> {
    return this.add(userId, kind, data, dedupeKey);
  }

  private async add(
    userId: number,
    kind: string,
    data: NotificationData,
    dedupeKey?: string,
  ): Promise<void> {
    const { count } = await this.prisma.notification.createMany({
      data: [
        {
          userId,
          kind,
          data: data as unknown as Prisma.InputJsonValue,
          dedupeKey: dedupeKey ?? null,
        },
      ],
      skipDuplicates: true,
    });
    if (count > 0) await this.trim(userId);
  }

  /** Keeps the list short: drops what falls off the end of the bell list. */
  private async trim(userId: number): Promise<void> {
    const old = await this.prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      skip: KEEP,
      select: { id: true },
    });
    if (old.length) {
      await this.prisma.notification.deleteMany({ where: { id: { in: old.map((n) => n.id) } } });
    }
  }
}
