import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ApiKeysService } from '../api-keys/api-keys.service';
import { apiError } from '../common/api-error';
import { getErrorMessage } from '../common/errors';
import { ImportSource } from '../generated/prisma/enums';
import { JobsService, otherLanguage } from '../jobs/jobs.service';
import { tooOld } from '../jobs/twins';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import type { SyncJobsInput, SyncJobsResult } from '../sync/sync.input';
import { apiCodeOf, JSearchClient, limitReached } from './jsearch.client';
import {
  datePosted,
  employmentTypes,
  isUsable,
  jsExternalId,
  mapJSearchJob,
  searchText,
} from './jsearch.mapper';
import type { JSearchJob } from './jsearch.types';

/** Bell notes: JSearch is almost used up, or used up, this month. */
export const JSEARCH_LOW = 'JSEARCH_LOW';
export const JSEARCH_LIMIT = 'JSEARCH_LIMIT';

/** Shown under the result when you picked no country or several: JSearch looks in one. */
export const JSEARCH_ONE_COUNTRY_WARNING =
  'JSearch looks in one country a search: the first one you picked, or Germany if you picked none.';

/** The search key of this source: an import with the same input continues and dedups together. */
export function jsearchKey(input: SyncJobsInput): string {
  const norm = (list: string[] | undefined) =>
    [...new Set((list ?? []).map((s) => s.trim().toLowerCase()).filter(Boolean))].sort((a, b) =>
      a.localeCompare(b),
    );
  return JSON.stringify({
    source: ImportSource.JSEARCH,
    titles: norm(input.titles),
    locations: norm(input.locations),
    country: countryOf(input),
    days: input.maxAgeDays,
    ...(input.remoteOnly ? { remoteOnly: true } : {}),
    ...(norm(input.languages).length ? { languages: norm(input.languages) } : {}),
    ...(norm(input.employmentTypes).length ? { employmentTypes: norm(input.employmentTypes) } : {}),
  });
}

/** JSearch searches one country; Germany unless the search names another. */
export function countryOf(input: SyncJobsInput): string {
  return (input.countryCodes?.[0] ?? 'de').toLowerCase();
}

/**
 * Imports jobs from JSearch (Google for Jobs) with the user's own key. Every run asks for one
 * page: up to 10 jobs for 1 request. "Continue import" asks for the next page of the same search.
 * The app counts each request against the monthly limit the user set in Settings.
 */
@Injectable()
export class JSearchSyncService {
  private readonly logger = new Logger(JSearchSyncService.name);

  constructor(
    private readonly client: JSearchClient,
    private readonly keys: ApiKeysService,
    private readonly jobs: JobsService,
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  async sync(
    input: SyncJobsInput,
    options: { userId: number; savedSearchId?: number; scheduled?: boolean },
  ): Promise<SyncJobsResult> {
    const { userId } = options;
    const key = await this.keys.secret(userId, 'JSEARCH');
    if (!key) {
      throw apiError(
        BadRequestException,
        'JSEARCH_KEY_MISSING',
        'Add your JSearch key in Settings > API keys first.',
      );
    }
    const usage = await this.keys.jsearchUsage(userId);
    if (usage?.limitReached) throw limitReached();

    const searchKey = jsearchKey(input);
    const resuming = input.resume ? await this.resumePoint(searchKey, userId) : null;
    const startedAt = resuming?.startedAt ?? new Date();

    // Count the request before sending it: a failed request still counts on JSearch's side.
    const counted = await this.keys.countJSearch(userId);
    let page;
    try {
      page = await this.client.search(
        {
          query: searchText(input.titles, input.locations),
          country: countryOf(input),
          cursor: resuming?.cursor ?? null,
          datePosted: datePosted(input.maxAgeDays),
          remoteOnly: input.remoteOnly,
          employmentTypes: employmentTypes(input.employmentTypes),
        },
        key,
      );
    } catch (error) {
      if (apiCodeOf(error) === 'JSEARCH_LIMIT_REACHED') await this.usedUp(userId);
      throw error;
    }
    if (counted?.warn) await this.tell(userId, JSEARCH_LOW, counted.limit - counted.used);
    if (counted && counted.used >= counted.limit) await this.usedUp(userId);

    const skip = (input.excludeTitles ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean);
    const listings = (page.data?.jobs ?? []).filter(isUsable);
    const wanted = listings.filter(
      (job) => !skip.some((word) => job.job_title.toLowerCase().includes(word)),
    );
    const saved = await this.save(wanted, userId, input.maxAgeDays, input.languages);
    const cursor = listings.length > 0 ? (page.data?.cursor ?? null) : null;

    const result: SyncJobsResult = {
      pages: 1,
      fetched: listings.length,
      created: saved.created,
      updated: saved.updated,
      totalAvailable: null,
      hasMore: cursor !== null,
      // JSearch has no credits; Settings shows the month's requests instead.
      creditsRemaining: counted ? Math.max(0, counted.limit - counted.used) : null,
      creditsCharged: 0,
      jobsAlreadyPaid: 0,
      // JSearch can't ask for "found since"; jobs already saved are skipped instead.
      newSince: null,
      resumed: input.resume,
      // JSearch looks in one country a search; say so when you picked none or several.
      warnings: input.countryCodes?.length === 1 ? [] : [JSEARCH_ONE_COUNTRY_WARNING],
      merged: saved.merged,
    };

    await this.prisma.syncRun.create({
      data: {
        searchKey,
        input: {
          source: ImportSource.JSEARCH,
          titles: input.titles,
          skills: [],
          countryCodes: [countryOf(input).toUpperCase()],
          locations: input.locations ?? [],
          languages: input.languages ?? [],
          skipFluentGerman: false,
          remoteOnly: input.remoteOnly,
          excludeTitles: input.excludeTitles ?? [],
          employmentTypes: input.employmentTypes ?? [],
          minSalaryEur: null,
          maxAgeDays: input.maxAgeDays,
          pageSize: 10,
          maxPages: 1,
          onlyNew: input.onlyNew,
          resume: input.resume,
        },
        startedAt,
        complete: !result.hasMore,
        fetched: result.fetched,
        created: result.created,
        updated: result.updated,
        creditsCharged: 0,
        jobsAlreadyPaid: 0,
        nextCursor: cursor,
        discoveredAtGte: null,
        savedSearchId: options.savedSearchId ?? null,
        scheduled: options.scheduled ?? false,
        userId,
      },
    });

    this.logger.log(
      `JSearch: ${result.fetched} jobs (${result.created} new, ${result.updated} already saved)`,
    );
    return result;
  }

  /**
   * Saves the jobs we don't have yet and puts them all on the user's list. A job another source
   * already saved under the same link is not saved twice: that one goes on the list instead.
   * Jobs you deleted are left out and not counted: they never come back.
   */
  private async save(
    all: (JSearchJob & { job_title: string; employer_name: string; job_apply_link: string })[],
    userId: number,
    maxAgeDays: number,
    languages?: string[],
  ): Promise<{ created: number; updated: number; merged: number }> {
    const removed = new Set(await this.jobs.removedIds(userId));
    const jobs = all.filter((job) => !removed.has(jsExternalId(job)));
    if (jobs.length === 0) return { created: 0, updated: 0, merged: 0 };
    const known = await this.prisma.job.findMany({
      where: {
        OR: [
          { externalId: { in: jobs.map(jsExternalId) } },
          { url: { in: jobs.map((job) => job.job_apply_link) } },
        ],
      },
      select: {
        id: true,
        externalId: true,
        url: true,
        postedAt: true,
        language: true,
        listedFor: { where: { userId }, select: { userId: true } },
      },
    });
    const seen = new Set(known.flatMap((job) => [job.externalId, job.url]));
    const fresh = jobs.filter(
      (job) => !seen.has(jsExternalId(job)) && !seen.has(job.job_apply_link),
    );
    // One page can name the same posting twice; keep the first.
    const unique = [...new Map(fresh.map((job) => [jsExternalId(job), job])).values()];
    // Saved before, maybe by someone else; only a job still young enough goes on this list.
    const now = new Date();
    const notMine = known.filter(
      (job) =>
        job.listedFor.length === 0 &&
        !(job.externalId && removed.has(job.externalId)) &&
        !tooOld(job, maxAgeDays, now) &&
        !otherLanguage(job.language, languages),
    );
    await this.jobs.list(
      userId,
      notMine.map((job) => job.id),
    );
    const {
      merged = 0,
      tooOld: old = 0,
      otherLanguage: wrong = 0,
    } = await this.jobs.upsertMany(
      unique.map((job) => mapJSearchJob(job)),
      userId,
      { maxAgeDays, now, languages },
    );
    const created = unique.length + notMine.length - merged - old - wrong;
    return { created, updated: Math.max(0, jobs.length - created - merged), merged };
  }

  /** The plan is used up: mark it, and tell the user once this month. */
  private async usedUp(userId: number): Promise<void> {
    if (await this.keys.blockJSearch(userId)) await this.tell(userId, JSEARCH_LIMIT, 0);
  }

  private async tell(userId: number, kind: string, count: number): Promise<void> {
    try {
      await this.notifications.push(userId, kind, {
        searchName: 'JSearch',
        count,
        fitMin: 0,
        jobs: [],
      });
    } catch (error) {
      this.logger.warn(`Could not add the ${kind} note: ${getErrorMessage(error)}`);
    }
  }

  // A cursor belongs to the key that fetched it, so you only continue your own imports.
  private async resumePoint(searchKey: string, userId: number) {
    const last = await this.prisma.syncRun.findFirst({
      where: { searchKey, userId },
      orderBy: { id: 'desc' },
    });
    if (!last || last.complete || !last.nextCursor) {
      throw apiError(
        BadRequestException,
        'NOTHING_TO_CONTINUE',
        'Nothing to continue: the last import of this search already fetched every page.',
      );
    }
    return { startedAt: last.startedAt, cursor: last.nextCursor };
  }
}
