import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import type { Prisma } from '../generated/prisma/client';
import { JobSource, Workplace } from '../generated/prisma/enums';
import { germanRequirement } from '../insights/german';
import { visaSponsorship } from '../jobs/visa';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import type { ChromeJobsModel, ChromeReplyModel } from './alert-jobs.model';
import type { AlertRaw } from './alert-jobs.service';
import { AlertJobsService, SKIP_EXCLUDED_TITLE, SKIP_GERMAN_LEVEL } from './alert-jobs.service';
import { germanLevelOf, needsMoreGerman } from './alert-match';
import type { ChromeLine } from './chrome-reply';
import { CHROME_BATCH, chromeRef, parseChromeReply } from './chrome-reply';

/** Bell: one note after a pasted reply, and the 8:00 "N jobs need Claude in Chrome". */
export const CHROME_DONE = 'CHROME_DONE';
export const CHROME_REMINDER = 'CHROME_REMINDER';

const WORKPLACE: Record<NonNullable<ChromeLine['remote']>, Workplace> = {
  yes: Workplace.REMOTE,
  hybrid: Workplace.HYBRID,
  no: Workplace.ONSITE,
};

interface LinkOnly {
  id: string;
  title: string;
  url: string;
  company: string;
  raw: AlertRaw;
}

/**
 * Claude in Chrome for the alert jobs no free source had: the app hands out the links, up to 10
 * per prompt, and reads the reply you paste back. The app never opens those pages itself; your
 * own Claude in Chrome does, in your browser, only when you start it.
 */
@Injectable()
export class AlertChromeService {
  private readonly logger = new Logger(AlertChromeService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly alerts: AlertJobsService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Alert jobs still "link only" after the free sources were tried, oldest first. */
  private async linkOnly(userId: number): Promise<LinkOnly[]> {
    const rows = await this.prisma.job.findMany({
      where: {
        source: JobSource.EMAIL_ALERT,
        description: null,
        postingStatus: 'active',
        url: { not: null },
        listedFor: { some: { userId } },
        hiddenBy: { none: { userId } },
        raw: { path: ['tries'], gte: 1 },
      },
      select: { id: true, title: true, url: true, raw: true, company: { select: { name: true } } },
      orderBy: { createdAt: 'asc' },
      take: 500,
    });
    return rows.flatMap((row) => {
      const raw = row.raw as unknown as AlertRaw | null;
      if (!raw?.alert || raw.chrome === 'blocked' || !row.url) return [];
      return [{ id: row.id, title: row.title, url: row.url, company: row.company.name, raw }];
    });
  }

  /** How many jobs need Claude in Chrome, and the next prompt's jobs. */
  async jobs(userId: number): Promise<ChromeJobsModel> {
    const all = await this.linkOnly(userId);
    return {
      total: all.length,
      batch: all.slice(0, CHROME_BATCH).map((job) => ({
        ref: chromeRef(job.id),
        jobId: job.id,
        url: job.url,
        title: job.title,
        company: job.company,
      })),
    };
  }

  /**
   * Reads a pasted reply and does what a free source's ad would: the full ad goes on the job,
   * a closed page moves it to Expired, and your rules run on what the page said.
   */
  async paste(userId: number, reply: string): Promise<ChromeReplyModel> {
    const result: ChromeReplyModel = {
      completed: 0,
      closed: 0,
      blocked: 0,
      skipped: 0,
      ignored: 0,
    };
    const { lines, bad } = parseChromeReply(reply);
    result.ignored += bad;
    const byRef = new Map((await this.linkOnly(userId)).map((job) => [chromeRef(job.id), job]));
    const [excluded, profile] = await Promise.all([
      this.alerts.excludedWords(userId),
      this.prisma.profile.findUnique({ where: { userId }, select: { languages: true } }),
    ]);
    const myGerman = germanLevelOf(profile?.languages ?? []);
    for (const line of lines) {
      const job = byRef.get(line.ref);
      if (!job) {
        result.ignored += 1;
        continue;
      }
      // Each job once, even when the reply has it twice.
      byRef.delete(line.ref);
      if (line.status === 'blocked') {
        await this.saveRaw(job.id, { ...job.raw, chrome: 'blocked' });
        result.blocked += 1;
      } else if (line.status === 'closed') {
        await this.prisma.job.update({
          where: { id: job.id },
          data: { postingStatus: 'expired', expiredAt: new Date() },
        });
        result.closed += 1;
      } else if (!line.description) {
        result.ignored += 1;
      } else {
        const title = await this.complete(job, line);
        result.completed += 1;
        const asked = line.germanLevel ?? germanRequirement(line.description, line.language).level;
        const reason = excluded.some((word) => title.toLowerCase().includes(word))
          ? SKIP_EXCLUDED_TITLE
          : needsMoreGerman(asked, myGerman)
            ? SKIP_GERMAN_LEVEL
            : null;
        if (reason) {
          await this.alerts.skipJob(userId, job.id, reason);
          result.skipped += 1;
        }
      }
    }
    if (result.completed + result.closed > 0) {
      await this.notifications.push(userId, CHROME_DONE, {
        searchName: '',
        count: result.completed,
        fitMin: 0,
        jobs: [],
        kept: result.closed,
        hidden: result.skipped,
      });
    }
    return result;
  }

  /** Puts what the page said on the job. Returns its title. */
  private async complete(job: LinkOnly, line: ChromeLine): Promise<string> {
    const title = line.title ?? job.title;
    await this.prisma.job.update({
      where: { id: job.id },
      data: {
        title,
        description: line.description,
        ...(line.city ? { city: line.city } : {}),
        ...(line.remote ? { workplace: WORKPLACE[line.remote] } : {}),
        ...(line.language ? { language: line.language } : {}),
        ...(line.postedAt ? { postedAt: line.postedAt } : {}),
        visa: visaSponsorship(line.description),
        raw: {
          ...job.raw,
          found: { source: 'CLAUDE_IN_CHROME', externalId: '', url: job.url },
        },
      },
    });
    return title;
  }

  private async saveRaw(jobId: string, raw: AlertRaw): Promise<void> {
    await this.prisma.job.update({
      where: { id: jobId },
      data: { raw: raw as unknown as Prisma.InputJsonValue },
    });
  }

  /** 8:00: "23 jobs need Claude in Chrome", for each user who has some (Settings › Gmail). */
  @Cron('0 8 * * *')
  async remindEveryone(): Promise<void> {
    const profiles = await this.prisma.profile.findMany({
      where: { alertJobs: true, alertChromeReminder: true },
      select: { userId: true },
    });
    for (const { userId } of profiles) {
      try {
        const count = (await this.linkOnly(userId)).length;
        if (count === 0) continue;
        await this.notifications.push(userId, CHROME_REMINDER, {
          searchName: '',
          count,
          fitMin: 0,
          jobs: [],
        });
      } catch (error) {
        this.logger.warn(`Claude in Chrome reminder for user ${userId} failed: ${String(error)}`);
      }
    }
  }
}
