import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { ApiKeysService } from '../api-keys/api-keys.service';
import { getErrorMessage } from '../common/errors';
import { apiCodeOf } from '../jsearch/jsearch.client';
import { NotificationsService } from '../notifications/notifications.service';
import { CronLockService } from '../prisma/cron-lock.service';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { AutopilotService } from './autopilot.service';
import { SavedSearchesService } from './saved-searches.service';
import { nextRunAfter, startOfDay } from './schedule';

export interface ImportBudget {
  /** Credits this user's imports used since midnight (server time). */
  used: number;
  /** Admin › Limits, per user: scheduled runs stop before going over it. */
  cap: number;
}

const formatTime = (date: Date) =>
  date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

/** The note on a JSearch search that waits for next month. The web app shows it as "Paused". */
export const JSEARCH_PAUSED = 'JSEARCH_PAUSED';
const jsearchPaused = (now: Date) => {
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  return `${JSEARCH_PAUSED} ${next.toISOString().slice(0, 10)}`;
};

/**
 * Runs saved searches on their schedule. Every minute it picks the searches whose
 * nextRunAt has passed and imports "only new" jobs for each with its owner's token, unless that
 * could push the owner's credits today over the daily limit (Admin › Limits). When a run finds new jobs, every user they fit
 * gets a notification.
 */
@Injectable()
export class SchedulerService {
  private readonly logger = new Logger(SchedulerService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly locks: CronLockService,
    private readonly savedSearches: SavedSearchesService,
    private readonly settings: SettingsService,
    private readonly notifications: NotificationsService,
    private readonly autopilot: AutopilotService,
    private readonly keys: ApiKeysService,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async tick(): Promise<void> {
    // Tests drive runDue() directly. The lock stops a slow run overlapping the next tick, here or
    // in another process.
    // Off in .env or on Admin › Limits: schedules wait, nothing is lost.
    if (!(await this.settings.schedulerOn())) return;
    await this.locks.runExclusive('saved-search-scheduler', (signal) =>
      this.runDue(new Date(), signal),
    );
  }

  async budget(userId: number, now = new Date()): Promise<ImportBudget> {
    const { _sum } = await this.prisma.syncRun.aggregate({
      where: { userId, finishedAt: { gte: startOfDay(now) } },
      _sum: { creditsCharged: true },
    });
    const { dailyCreditCap } = await this.settings.get();
    return { used: _sum.creditsCharged ?? 0, cap: dailyCreditCap };
  }

  /**
   * Runs every search that is due at `now`. Returns how many it ran. Stops before the next search
   * when `signal` is aborted (the cron lock was lost); the rest stay due for the next tick.
   */
  async runDue(now: Date, signal?: AbortSignal): Promise<number> {
    const due = await this.prisma.savedSearch.findMany({
      where: { schedule: { not: 'OFF' }, nextRunAt: { lte: now } },
      orderBy: { nextRunAt: 'asc' },
    });

    let ran = 0;
    for (const search of due) {
      if (signal?.aborted) break;
      // Book the next time first, so a failure or a slow run can't make it fire twice. Only if
      // nobody booked it since we read it (another process, or a schedule changed meanwhile).
      const { count } = await this.prisma.savedSearch.updateMany({
        where: { id: search.id, nextRunAt: search.nextRunAt, schedule: search.schedule },
        data: { nextRunAt: nextRunAfter(search.schedule, search.runAt, now) },
      });
      if (count === 0) continue;

      // JSearch used up this month: the search waits for the next month (no request, no error).
      if (
        search.source === 'JSEARCH' &&
        (await this.keys.jsearchUsage(search.userId, now))?.limitReached
      ) {
        await this.note(search.id, jsearchPaused(now));
        continue;
      }

      const { used, cap } = await this.budget(search.userId, now);
      // The free sources have no credits to run out of.
      const usesCredits = [search.source, ...search.extraSources].includes('JOBHUNTER');
      const mostItCanCost = usesCredits ? search.pageSize * search.maxPages : 0;
      if (used + mostItCanCost > cap) {
        await this.note(
          search.id,
          `Skipped at ${formatTime(now)}: it can use up to ${mostItCanCost} credits and ${used} of today's ${cap} are used.`,
        );
        continue;
      }

      try {
        const startedAt = new Date();
        const result = await this.savedSearches.run(search.userId, search.id, false, {
          scheduled: true,
        });
        await this.note(
          search.id,
          `Ran at ${formatTime(now)}: ${result.created} new, ${result.updated} already saved.`,
        );
        ran += 1;
        if (result.created > 0) {
          // Autopilot's own bell note says what it did, so it replaces "new matches".
          const sorted = await this.autopilot.afterRun(search.userId, search.id, startedAt, now);
          if (!sorted) await this.tellOwner(search.userId, search.name, startedAt);
        }
      } catch (error) {
        if (apiCodeOf(error) === 'JSEARCH_LIMIT_REACHED') {
          await this.note(search.id, jsearchPaused(now));
          continue;
        }
        this.logger.warn(`Scheduled run of "${search.name}" failed: ${getErrorMessage(error)}`);
        await this.note(search.id, `Failed at ${formatTime(now)}: ${getErrorMessage(error)}`);
      }
    }
    return ran;
  }

  /**
   * Tells the search's owner about the jobs this run put on their list that fit them. Other users
   * don't see these jobs, so they aren't told. Never fails the run.
   */
  private async tellOwner(userId: number, searchName: string, startedAt: Date): Promise<void> {
    try {
      const added = await this.prisma.userJob.findMany({
        where: { userId, addedAt: { gte: startedAt } },
        select: { jobId: true },
      });
      await this.notifications.newMatches(
        searchName,
        added.map((row) => row.jobId),
        userId,
      );
    } catch (error) {
      this.logger.warn(`Could not send new-match notifications: ${getErrorMessage(error)}`);
    }
  }

  private async note(id: number, scheduleNote: string): Promise<void> {
    await this.prisma.savedSearch.update({ where: { id }, data: { scheduleNote } });
  }
}
