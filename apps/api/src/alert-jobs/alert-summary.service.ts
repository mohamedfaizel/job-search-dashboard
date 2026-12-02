import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { getErrorMessage } from '../common/errors';
import { Prisma } from '../generated/prisma/client';
import { FitService } from '../insights/fit.service';
import type { NotificationJobModel } from '../notifications/notification.model';
import { NotificationsService, TOP_JOBS } from '../notifications/notifications.service';
import { CronLockService } from '../prisma/cron-lock.service';
import { PrismaService } from '../prisma/prisma.service';
import { AlertChromeService, CHROME_REMINDER } from './alert-chrome.service';
import { ALERT_JOBS, readDigest } from './alert-jobs.service';
import { AlertSetupService } from './alert-setup.service';

/** The summary names the alert jobs with at least this Fit. */
export const SUMMARY_FIT = 90;

/**
 * The 8:00 alert summary: one bell note for everything your job alert emails brought since the
 * last one ("18 jobs from 6 alert emails: 11 complete, 3 already in your list, 4 skipped"), the
 * best Fits, how many still need Claude in Chrome, and one company to watch. On a day with no
 * alert jobs, only the Claude in Chrome reminder (when it is on and some need it).
 */
@Injectable()
export class AlertSummaryService {
  private readonly logger = new Logger(AlertSummaryService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly locks: CronLockService,
    private readonly fits: FitService,
    private readonly notifications: NotificationsService,
    private readonly chrome: AlertChromeService,
    private readonly setup: AlertSetupService,
    private readonly config: ConfigService,
  ) {}

  /** Every day at 8:00, server time. Off with SCHEDULER_ENABLED=false, like the other notes. */
  @Cron('0 8 * * *')
  async tick(): Promise<void> {
    if (this.config.get<string>('SCHEDULER_ENABLED') === 'false') return;
    await this.locks.runExclusive('alert-summary', () => this.sendEveryone());
  }

  async sendEveryone(): Promise<void> {
    const profiles = await this.prisma.profile.findMany({
      where: { alertJobs: true },
      select: { userId: true, alertDigest: true, alertChromeReminder: true },
    });
    for (const profile of profiles) {
      try {
        await this.send(profile.userId, profile.alertDigest, profile.alertChromeReminder);
      } catch (error) {
        this.logger.warn(
          `Alert summary for user ${String(profile.userId)} failed: ${getErrorMessage(error)}`,
        );
      }
    }
  }

  private async send(userId: number, stored: unknown, reminder: boolean): Promise<void> {
    if (stored !== null) {
      // Cleared first, so a failure can't send the same counts twice. Only if the counts are
      // still the ones we read: when another process cleared them first, it sends them.
      const { count } = await this.prisma.profile.updateMany({
        where: { userId, alertDigest: { equals: stored as Prisma.InputJsonValue } },
        data: { alertDigest: Prisma.DbNull },
      });
      if (count === 0) return;
    }
    const digest = readDigest(stored);
    const chrome = reminder ? await this.chrome.count(userId) : 0;
    if (digest.jobs === 0) {
      if (chrome > 0) {
        await this.notifications.push(userId, CHROME_REMINDER, {
          searchName: '',
          count: chrome,
          fitMin: 0,
          jobs: [],
        });
      }
      return;
    }
    const [good, watch] = await Promise.all([
      this.goodJobs(userId, digest.jobIds),
      this.setup.suggestions(userId),
    ]);
    const top = watch[0];
    await this.notifications.push(userId, ALERT_JOBS, {
      searchName: '',
      count: digest.jobs,
      fitMin: SUMMARY_FIT,
      jobs: good.slice(0, TOP_JOBS),
      mails: digest.mails,
      kept: digest.completed,
      hidden: digest.skipped,
      alerts: {
        already: digest.already,
        good: good.length,
        chrome,
        watch: top ? { companyId: top.companyId, company: top.company, jobs: top.jobs } : null,
      },
    });
  }

  /** The completed alert jobs still on your list with a Fit of at least 90, best first. */
  private async goodJobs(userId: number, jobIds: string[]): Promise<NotificationJobModel[]> {
    if (jobIds.length === 0) return [];
    await this.fits.ensureFresh(userId);
    const rows = await this.prisma.job.findMany({
      where: {
        id: { in: jobIds },
        listedFor: { some: { userId } },
        hiddenBy: { none: { userId } },
      },
      select: {
        id: true,
        title: true,
        company: { select: { name: true } },
        fits: { where: { userId, estimate: false }, select: { score: true } },
      },
    });
    return rows
      .map((row) => ({
        id: row.id,
        title: row.title,
        company: row.company.name,
        fit: row.fits[0]?.score ?? 0,
      }))
      .filter((job) => job.fit >= SUMMARY_FIT)
      .sort((a, b) => b.fit - a.fit);
  }
}
