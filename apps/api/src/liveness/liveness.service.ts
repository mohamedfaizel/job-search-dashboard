import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { apiError } from '../common/api-error';
import { ApplicationStatus, PostingCheck } from '../generated/prisma/enums';
import { NotificationsService } from '../notifications/notifications.service';
import { CronLockService } from '../prisma/cron-lock.service';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import type { Verdict } from './judge';
import { judge } from './judge';
import { PageFetcher } from './page-fetcher';
import { UnsafeUrlError } from './safe-fetch';

/** A job checked this recently isn't fetched again when you press "Check now". */
const RECHECK_AFTER_MS = 10 * 60 * 1000;
/** The nightly run skips jobs checked within this long (a manual check, or last night). */
const NIGHTLY_SKIP_MS = 20 * 60 * 60 * 1000;
/** How many links the nightly run opens at the same time. Small, to be polite to job sites. */
const PARALLEL = 4;
/** Before a kit is written, a job checked longer ago than this is checked again. */
const BEFORE_KIT_MS = 6 * 60 * 60 * 1000;
/** The bell note when a closed job leaves your Apply queue. */
export const QUEUE_CLOSED = 'QUEUE_CLOSED';
const GONE = ['expired', 'closed'];

/** Statuses where you still might apply, so the check matters most. */
const STILL_DECIDING: ApplicationStatus[] = [ApplicationStatus.SAVED];

const wait = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

/**
 * "Is this job still open?" Opens the job's link, reads the page, and marks the job "expired"
 * when it is clearly closed. Runs when you ask (popup, Apply tab) and every night.
 */
@Injectable()
export class LivenessService {
  private readonly logger = new Logger(LivenessService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly locks: CronLockService,
    private readonly fetcher: PageFetcher,
    private readonly config: ConfigService,
    private readonly settings: SettingsService,
    private readonly notifications: NotificationsService,
  ) {}

  private get timeoutMs(): number {
    return Number(this.config.get<string>('STILL_OPEN_TIMEOUT_MS') ?? 15_000);
  }

  /** STILL_OPEN_NIGHTLY_LIMIT: the most jobs one nightly run checks. */
  get nightlyLimit(): number {
    return Number(this.config.get<string>('STILL_OPEN_NIGHTLY_LIMIT') ?? 300);
  }

  /** Opens one job's link and saves what it found. Returns the verdict. */
  async check(jobId: string, now = new Date()): Promise<Verdict> {
    const job = await this.prisma.job.findUnique({
      where: { id: jobId },
      select: { url: true, checkedAt: true, lastCheck: true, checkReason: true },
    });
    if (!job)
      throw apiError(NotFoundException, 'JOB_NOT_FOUND', `Job ${jobId} not found`, { id: jobId });

    // Pressing the button twice, or opening the Apply tab again, doesn't hit the site again.
    if (
      job.checkedAt &&
      job.lastCheck &&
      now.getTime() - job.checkedAt.getTime() < RECHECK_AFTER_MS
    ) {
      return {
        result: job.lastCheck,
        reason: (job.checkReason ?? 'LOOKS_OPEN') as Verdict['reason'],
      };
    }

    const verdict = job.url
      ? await this.open(job.url)
      : ({ result: 'UNKNOWN', reason: 'NO_LINK' } as const);
    await this.record(jobId, verdict, now);
    return verdict;
  }

  /** Fetches and judges a link. Network trouble is UNKNOWN, never CLOSED. */
  async open(url: string): Promise<Verdict> {
    try {
      return judge(await this.fetcher.get(url, this.timeoutMs));
    } catch (error) {
      if (error instanceof UnsafeUrlError) return { result: 'UNKNOWN', reason: 'NO_LINK' };
      const name = error instanceof Error ? error.name : '';
      if (name === 'TimeoutError' || name === 'AbortError')
        return { result: 'UNKNOWN', reason: 'TIMEOUT' };
      return { result: 'UNKNOWN', reason: 'UNREACHABLE' };
    }
  }

  /** Saves a verdict. CLOSED expires the job; OPEN brings back one we wrongly expired. */
  async record(jobId: string, verdict: Verdict, now: Date): Promise<void> {
    const job = await this.prisma.job.findUniqueOrThrow({
      where: { id: jobId },
      select: { postingStatus: true, expiredAt: true },
    });
    const status =
      verdict.result === 'CLOSED'
        ? { postingStatus: 'expired', expiredAt: job.expiredAt ?? now }
        : verdict.result === 'OPEN' && job.postingStatus === 'expired'
          ? { postingStatus: 'active', expiredAt: null }
          : {};
    await this.prisma.job.update({
      where: { id: jobId },
      data: {
        checkedAt: now,
        lastCheck: PostingCheck[verdict.result],
        checkReason: verdict.reason,
        ...status,
      },
    });
    if (verdict.result === 'CLOSED') await this.leaveQueues([jobId]);
  }

  /**
   * Closed jobs leave every Apply queue they are in, and each owner gets a bell note. Safe to
   * repeat: a job no longer in a queue does nothing, and the note has a dedupe key per job.
   */
  async leaveQueues(jobIds: string[]): Promise<void> {
    if (jobIds.length === 0) return;
    const items = await this.prisma.applyQueueItem.findMany({
      where: { jobId: { in: jobIds } },
      select: { userId: true, job: { select: { id: true, title: true, company: true } } },
    });
    for (const { userId, job } of items) {
      await this.prisma.applyQueueItem.deleteMany({ where: { userId, jobId: job.id } });
      await this.notifications.push(
        userId,
        QUEUE_CLOSED,
        {
          searchName: '',
          count: 1,
          fitMin: 0,
          jobs: [{ id: job.id, title: job.title, company: job.company.name, fit: 0 }],
        },
        `queue-closed:${String(userId)}:${job.id}`,
      );
    }
  }

  /**
   * Right before apply kits are written: which of these jobs are gone. Jobs not checked in the
   * last 6 hours are checked now (when the admin has the check on), so no AI money goes into a
   * letter for a closed ad. A site that blocks the check counts as open: most big boards do.
   */
  async closedAmong(jobIds: string[], now = new Date()): Promise<Set<string>> {
    if (jobIds.length === 0) return new Set();
    const jobs = await this.prisma.job.findMany({
      where: { id: { in: jobIds } },
      select: { id: true, url: true, checkedAt: true, postingStatus: true },
    });
    const closed = new Set(jobs.filter((job) => GONE.includes(job.postingStatus)).map((j) => j.id));
    if (await this.settings.stillOpenOn()) {
      const due = jobs
        .filter((job) => !closed.has(job.id) && job.url)
        .filter((job) => !job.checkedAt || now.getTime() - job.checkedAt.getTime() > BEFORE_KIT_MS)
        .map((job) => job.id);
      for (let i = 0; i < due.length; i += PARALLEL) {
        const batch = due.slice(i, i + PARALLEL);
        const verdicts = await Promise.all(batch.map((id) => this.check(id, now)));
        verdicts.forEach((verdict, k) => {
          const id = batch[k];
          if (id && verdict.result === 'CLOSED') closed.add(id);
        });
      }
    }
    await this.leaveQueues([...closed]);
    return closed;
  }

  // Every night at 03:00 server time, when nobody is waiting for it.
  @Cron('0 3 * * *')
  async nightly(): Promise<void> {
    if (!(await this.settings.stillOpenOn())) return;
    await this.locks.runExclusive('still-open-check', async (signal) => {
      const counts = await this.checkDue(new Date(), this.nightlyLimit, 500, signal);
      this.logger.log(
        `Still-open check: ${counts.checked} jobs, ${counts.closed} expired, ${counts.unknown} unclear`,
      );
    });
  }

  /**
   * The nightly run. Checks jobs that are still open, have a link, and weren't checked today:
   * first the ones someone saved or queued (you might apply), then the newest.
   */
  async checkDue(
    now: Date,
    limit = this.nightlyLimit,
    pauseMs = 500,
    /** Aborted when the cron lock was lost: stop after the jobs being checked now. */
    signal?: AbortSignal,
  ): Promise<{ checked: number; closed: number; unknown: number }> {
    const base = {
      url: { not: null },
      postingStatus: { notIn: GONE },
      OR: [{ checkedAt: null }, { checkedAt: { lt: new Date(now.getTime() - NIGHTLY_SKIP_MS) } }],
    };
    const wanted = await this.prisma.job.findMany({
      where: {
        ...base,
        AND: {
          OR: [
            { applications: { some: { status: { in: STILL_DECIDING } } } },
            { applyQueue: { some: {} } },
          ],
        },
      },
      select: { id: true },
      orderBy: { postedAt: 'desc' },
      take: limit,
    });
    const rest =
      wanted.length < limit
        ? await this.prisma.job.findMany({
            where: { ...base, id: { notIn: wanted.map((job) => job.id) } },
            select: { id: true },
            orderBy: { postedAt: 'desc' },
            take: limit - wanted.length,
          })
        : [];
    const ids = [...wanted, ...rest].map((job) => job.id);

    const counts = { checked: 0, closed: 0, unknown: 0 };
    for (let i = 0; i < ids.length && !signal?.aborted; i += PARALLEL) {
      const verdicts = await Promise.all(
        ids.slice(i, i + PARALLEL).map((id) => this.check(id, now)),
      );
      for (const verdict of verdicts) {
        counts.checked += 1;
        if (verdict.result === 'CLOSED') counts.closed += 1;
        if (verdict.result === 'UNKNOWN') counts.unknown += 1;
      }
      if (pauseMs > 0 && i + PARALLEL < ids.length) await wait(pauseMs);
    }
    return counts;
  }
}
