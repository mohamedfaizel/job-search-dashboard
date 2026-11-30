import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { apiError } from '../common/api-error';
import type { GmailAccount, Prisma } from '../generated/prisma/client';
import { JobSource } from '../generated/prisma/enums';
import type { AlertJob } from '../gmail/alert-mail';
import { ALERT_SENDERS, parseAlertMail, senderBoard } from '../gmail/alert-mail';
import { GmailClient } from '../gmail/gmail.client';
import { decryptToken, tokenKey } from '../gmail/token-crypto';
import { germanRequirement } from '../insights/german';
import type { MappedJob } from '../jobhunter/jobhunter.mapper';
import { JobsService } from '../jobs/jobs.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import type { FoundAd } from './alert-complete.service';
import { AlertCompleteService, CompleteRun } from './alert-complete.service';
import type { AlertJobsModel, AlertRunModel } from './alert-jobs.model';
import { germanLevelOf, needsMoreGerman } from './alert-match';

/** The first run reads this far back; later runs read what came in since the last one. */
const FIRST_LOOK_BACK_DAYS = 14;
const MAX_MAILS = 50;
/** Full ads one run looks for per user. The rest wait for the next hour. */
const MAX_COMPLETE = 15;
/** A job no source had is looked for this many times, then waits for Claude in Chrome. */
export const MAX_TRIES = 2;
/** Jobs your rules skipped stay under Hidden this long, in case a rule was too strict. */
const SKIPPED_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Bell: the jobs one run added from your job alert emails. */
export const ALERT_JOBS = 'ALERT_JOBS';

/** Why a rule skipped a job (HiddenJob.reason). The web app turns them into words. */
export const SKIP_EXCLUDED_TITLE = 'EXCLUDED_TITLE';
export const SKIP_GERMAN_LEVEL = 'GERMAN_LEVEL';

/** What we keep about the email a job came from (Job.raw). */
export interface AlertRaw {
  alert: { board: string; mailId: string; url: string; subject: string; truncated: boolean };
  tries?: number;
  /** Claude in Chrome could not read the page (login or captcha): it isn't offered again. */
  chrome?: 'blocked';
  found?: { source: string; externalId: string; url: string | null };
}

interface Counts {
  mails: number;
  added: number;
  completed: number;
  skipped: number;
}

const alertExternalId = (board: string, ref: string) => `mail:${board}:${ref}`;

/** A job from an email in the shape we store: what the email says, the ad comes later. */
function toMapped(
  job: AlertJob,
  mail: { id: string; subject: string; receivedAt: Date },
  board: string,
): MappedJob {
  const raw: AlertRaw = {
    alert: {
      board,
      mailId: mail.id,
      url: job.url,
      subject: mail.subject.slice(0, 200),
      truncated: job.truncated,
    },
  };
  return {
    company: { name: job.company.slice(0, 200), domain: null, logoUrl: null },
    job: {
      externalId: alertExternalId(board, job.ref),
      source: JobSource.EMAIL_ALERT,
      title: job.title.slice(0, 300),
      url: job.url,
      postedAt: mail.receivedAt,
      skills: [],
      city: job.city,
      location: job.location,
      provider: board,
      postingStatus: 'active',
      raw: raw as unknown as Prisma.InputJsonValue,
    },
  };
}

/**
 * Adds the jobs in your job alert emails (StepStone, LinkedIn, Indeed, XING…) to Job posts,
 * every hour, read-only. Each one is completed with its full ad from a free source, and jobs
 * that fail your saved searches' rules go under Hidden as "Skipped" for 30 days.
 */
@Injectable()
export class AlertJobsService {
  private readonly logger = new Logger(AlertJobsService.name);
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly client: GmailClient,
    private readonly jobs: JobsService,
    private readonly complete: AlertCompleteService,
    private readonly notifications: NotificationsService,
    private readonly config: ConfigService,
  ) {}

  /** Settings › Gmail: on or off, the senders found, and how many jobs wait under Skipped. */
  async settings(userId: number): Promise<AlertJobsModel> {
    const [profile, byBoard, skipped, account] = await Promise.all([
      this.prisma.profile.findUnique({
        where: { userId },
        select: { alertJobs: true, alertSendersOff: true, alertChromeReminder: true },
      }),
      this.prisma.job.groupBy({
        by: ['provider'],
        where: { source: JobSource.EMAIL_ALERT, listedFor: { some: { userId } } },
        _count: { _all: true },
      }),
      this.skippedCount(userId),
      this.prisma.gmailAccount.findFirst({
        where: { userId, alertsCheckedAt: { not: null } },
        orderBy: { alertsCheckedAt: 'desc' },
        select: { alertsCheckedAt: true },
      }),
    ]);
    const off = profile?.alertSendersOff ?? [];
    return {
      on: profile?.alertJobs ?? false,
      chromeReminder: profile?.alertChromeReminder ?? true,
      senders: ALERT_SENDERS.map((sender) => ({
        board: sender.board,
        name: sender.name,
        on: !off.includes(sender.board),
        jobs: byBoard.find((row) => row.provider === sender.board)?._count._all ?? 0,
      })),
      skipped,
      checkedAt: account?.alertsCheckedAt ?? null,
    };
  }

  skippedCount(userId: number): Promise<number> {
    return this.prisma.hiddenJob.count({ where: { userId, reason: { not: null } } });
  }

  /** Settings › Gmail: the 8:00 bell reminder for jobs that need Claude in Chrome. */
  async setChromeReminder(userId: number, on: boolean): Promise<boolean> {
    await this.prisma.profile.upsert({
      where: { userId },
      create: { userId, alertChromeReminder: on },
      update: { alertChromeReminder: on },
      select: { userId: true },
    });
    return on;
  }

  async setOn(userId: number, on: boolean): Promise<boolean> {
    await this.prisma.profile.upsert({
      where: { userId },
      create: { userId, alertJobs: on },
      update: { alertJobs: on },
      select: { userId: true },
    });
    return on;
  }

  /** Reads (or stops reading) one board's alert emails. */
  async setSender(userId: number, board: string, on: boolean): Promise<boolean> {
    if (!ALERT_SENDERS.some((sender) => sender.board === board)) {
      throw apiError(BadRequestException, 'UNKNOWN_ALERT_SENDER', `Unknown sender ${board}`);
    }
    const profile = await this.prisma.profile.findUnique({
      where: { userId },
      select: { alertSendersOff: true },
    });
    const off = (profile?.alertSendersOff ?? []).filter((name) => name !== board);
    const next = on ? off : [...off, board];
    await this.prisma.profile.upsert({
      where: { userId },
      create: { userId, alertSendersOff: next },
      update: { alertSendersOff: next },
      select: { userId: true },
    });
    return on;
  }

  /** Every hour, half past (the employer-reply check runs on the hour). */
  @Cron('30 * * * *')
  async runEveryone(): Promise<void> {
    if (this.config.get<string>('GMAIL_SYNC_ENABLED') === 'false' || !this.client.configured)
      return;
    if (this.running) return;
    this.running = true;
    try {
      const profiles = await this.prisma.profile.findMany({
        where: { alertJobs: true, user: { gmailAccounts: { some: {} } } },
        select: { userId: true },
      });
      const run = new CompleteRun();
      for (const { userId } of profiles) {
        await this.runUser(userId, run).catch((error: unknown) => {
          this.logger.warn(`Alert emails of user ${userId} failed: ${String(error)}`);
        });
      }
    } finally {
      this.running = false;
    }
  }

  /** Reads one user's new alert emails, adds and completes their jobs, and rings the bell. */
  async runUser(userId: number, run = new CompleteRun()): Promise<AlertRunModel> {
    const counts: Counts = { mails: 0, added: 0, completed: 0, skipped: 0 };
    const warnings: string[] = [];
    await this.dropOldSkipped(userId);
    const profile = await this.prisma.profile.findUnique({
      where: { userId },
      select: { alertJobs: true, alertSendersOff: true, languages: true },
    });
    if (!profile?.alertJobs) return { ...counts, warnings };
    const senders = ALERT_SENDERS.filter(
      (sender) => !profile.alertSendersOff.includes(sender.board),
    );
    const accounts = await this.prisma.gmailAccount.findMany({ where: { userId } });
    const mapped = new Map<string, MappedJob>();
    for (const account of senders.length > 0 ? accounts : []) {
      try {
        const found = await this.readAccount(
          account,
          senders.flatMap((sender) => sender.from),
        );
        counts.mails += found.mails;
        for (const job of found.jobs) mapped.set(job.job.externalId, job);
      } catch (error) {
        this.logger.warn(`Alert emails of account ${account.id} failed: ${String(error)}`);
        warnings.push(`${account.email}: Gmail could not be read. Try again later.`);
      }
    }
    const fresh = await this.save(userId, [...mapped.values()], counts);
    await this.finish(userId, fresh, germanLevelOf(profile.languages), counts, run);
    if (counts.added > 0) {
      await this.notifications.push(userId, ALERT_JOBS, {
        searchName: '',
        count: counts.added,
        fitMin: 0,
        jobs: [],
        mails: counts.mails,
        kept: counts.completed,
        hidden: counts.skipped,
      });
    }
    return { ...counts, warnings };
  }

  private async readAccount(
    account: GmailAccount,
    from: string[],
  ): Promise<{ mails: number; jobs: MappedJob[] }> {
    const startedAt = new Date();
    const access = await this.client.accessToken(
      decryptToken(account.refreshToken, tokenKey(this.config)),
    );
    const after =
      account.alertsCheckedAt ?? new Date(startedAt.getTime() - FIRST_LOOK_BACK_DAYS * DAY_MS);
    const mails = await this.client.alertMail(access, from, after, MAX_MAILS);
    const jobs = mails.flatMap((mail) => {
      const board = senderBoard(mail.from);
      return board ? parseAlertMail(board, mail.text).map((job) => toMapped(job, mail, board)) : [];
    });
    await this.prisma.gmailAccount.update({
      where: { id: account.id },
      data: { alertsCheckedAt: startedAt },
    });
    return { mails: mails.length, jobs };
  }

  /**
   * Puts the email jobs on the user's list. A job we already have (from an earlier email or
   * another user's) is only listed, so its completed ad is kept. Returns the new jobs' ids.
   */
  private async save(userId: number, mapped: MappedJob[], counts: Counts): Promise<string[]> {
    if (mapped.length === 0) return [];
    const ids = mapped.map((m) => m.job.externalId);
    const known = await this.prisma.job.findMany({
      where: { externalId: { in: ids } },
      select: { id: true, externalId: true, listedFor: { where: { userId } } },
    });
    const knownIds = new Set(known.map((job) => job.externalId));
    const notListed = known.filter((job) => job.listedFor.length === 0).map((job) => job.id);
    await this.jobs.list(userId, notListed);
    const result = await this.jobs.upsertMany(
      mapped.filter((m) => !knownIds.has(m.job.externalId)),
      userId,
    );
    counts.added += notListed.length + result.created;
    // The new ones, and earlier ones no source had yet (they are looked for again).
    const open = await this.prisma.job.findMany({
      where: {
        source: JobSource.EMAIL_ALERT,
        description: null,
        listedFor: { some: { userId } },
        hiddenBy: { none: { userId } },
      },
      select: { id: true },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    return open.map((job) => job.id);
  }

  /** Rules first (no lookup for a job you'd skip anyway), then the full ad, then German. */
  private async finish(
    userId: number,
    jobIds: string[],
    myGerman: string | null,
    counts: Counts,
    run: CompleteRun,
  ): Promise<void> {
    if (jobIds.length === 0) return;
    const excluded = await this.excludedWords(userId);
    const rows = await this.prisma.job.findMany({
      where: { id: { in: jobIds } },
      select: {
        id: true,
        title: true,
        city: true,
        location: true,
        raw: true,
        company: { select: { name: true } },
      },
    });
    let looked = 0;
    for (const job of rows) {
      const title = job.title.toLowerCase();
      if (excluded.some((word) => title.includes(word))) {
        await this.skip(userId, job.id, SKIP_EXCLUDED_TITLE, counts);
        continue;
      }
      const raw = job.raw as unknown as AlertRaw | null;
      if (!raw?.alert || (raw.tries ?? 0) >= MAX_TRIES || looked >= MAX_COMPLETE) continue;
      looked += 1;
      const found = await this.complete.find(
        userId,
        {
          title: job.title,
          truncated: raw.alert.truncated,
          company: job.company.name,
          city: job.city,
        },
        run,
      );
      if (!found) {
        await this.prisma.job.update({
          where: { id: job.id },
          data: {
            raw: { ...raw, tries: (raw.tries ?? 0) + 1 },
          },
        });
        continue;
      }
      counts.completed += 1;
      const heldBy = await this.applyAd(userId, job.id, raw, found);
      const german = germanRequirement(
        found.mapped.job.description ?? null,
        found.mapped.job.language ?? null,
      );
      if (needsMoreGerman(german.level, myGerman)) {
        await this.skip(userId, heldBy, SKIP_GERMAN_LEVEL, counts);
      }
    }
  }

  /**
   * Gives the email job its full ad. When we already have that ad as a job of its own, that job
   * goes on the list instead (with this board in "also on") and the email copy comes off it.
   * Returns the id of the job that now holds the ad.
   */
  private async applyAd(
    userId: number,
    jobId: string,
    raw: AlertRaw,
    found: FoundAd,
  ): Promise<string> {
    const ad = found.mapped.job;
    const other = await this.prisma.job.findUnique({
      where: { externalId: ad.externalId },
      select: { id: true, alsoOn: true },
    });
    if (other && other.id !== jobId) {
      await this.jobs.list(userId, [other.id]);
      if (!other.alsoOn.includes(raw.alert.board)) {
        await this.prisma.job.update({
          where: { id: other.id },
          data: { alsoOn: { push: raw.alert.board } },
        });
      }
      await this.prisma.userJob.deleteMany({ where: { userId, jobId } });
      return other.id;
    }
    const next: AlertRaw = {
      ...raw,
      found: { source: ad.source, externalId: ad.externalId, url: ad.url ?? null },
    };
    await this.prisma.job.update({
      where: { id: jobId },
      data: {
        title: ad.title,
        url: ad.url ?? raw.alert.url,
        description: ad.description ?? null,
        language: ad.language ?? null,
        visa: ad.visa ?? null,
        workplace: ad.workplace ?? null,
        jobFunction: ad.jobFunction ?? null,
        countryCode: ad.countryCode ?? null,
        ...(ad.salaryMinUsd ? { salaryMinUsd: ad.salaryMinUsd } : {}),
        ...(ad.salaryMaxUsd ? { salaryMaxUsd: ad.salaryMaxUsd } : {}),
        alsoOn: { push: found.board },
        raw: next as unknown as Prisma.InputJsonValue,
      },
    });
    return jobId;
  }

  /** The words your saved searches skip in titles ("werkstudent", "senior"). */
  async excludedWords(userId: number): Promise<string[]> {
    const searches = await this.prisma.savedSearch.findMany({
      where: { userId },
      select: { excludeTitles: true },
    });
    return [
      ...new Set(
        searches.flatMap((search) =>
          search.excludeTitles.map((word) => word.trim().toLowerCase()).filter(Boolean),
        ),
      ),
    ];
  }

  private async skip(userId: number, jobId: string, reason: string, counts: Counts) {
    await this.skipJob(userId, jobId, reason);
    counts.skipped += 1;
  }

  /** Hides a job because one of your rules says so; it waits under Hidden for 30 days. */
  async skipJob(userId: number, jobId: string, reason: string): Promise<void> {
    await this.prisma.hiddenJob.upsert({
      where: { userId_jobId: { userId, jobId } },
      create: { userId, jobId, reason },
      update: {},
    });
  }

  /** Skipped jobs older than 30 days come off the list for good. */
  private async dropOldSkipped(userId: number): Promise<void> {
    const old = await this.prisma.hiddenJob.findMany({
      where: {
        userId,
        reason: { not: null },
        hiddenAt: { lt: new Date(Date.now() - SKIPPED_DAYS * DAY_MS) },
      },
      select: { jobId: true },
    });
    if (old.length === 0) return;
    const jobIds = old.map((row) => row.jobId);
    await this.prisma.$transaction([
      this.prisma.hiddenJob.deleteMany({ where: { userId, jobId: { in: jobIds } } }),
      this.prisma.userJob.deleteMany({ where: { userId, jobId: { in: jobIds } } }),
    ]);
  }
}
