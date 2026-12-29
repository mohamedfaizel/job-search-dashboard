import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ApiKeysService } from '../api-keys/api-keys.service';
import { apiError } from '../common/api-error';
import { ImportSource } from '../generated/prisma/enums';
import { JobsService } from '../jobs/jobs.service';
import { apiCodeOf } from '../jsearch/jsearch.client';
import { PrismaService } from '../prisma/prisma.service';
import { EUR_TO_USD } from '../salary/salary';
import { recordRun, simpleSearchKey } from '../sync/record-run';
import type { SyncJobsInput, SyncJobsResult } from '../sync/sync.input';
import { TheJobsApiClient, UnknownPlaceError } from './thejobsapi.client';
import {
  employmentTypes,
  isUsable,
  mapTheJobsApiJob,
  searchCountries,
  titleQuery,
  windowOf,
  yearlyUsd,
  type UsableJob,
} from './thejobsapi.mapper';
import type { TheJobsApiCountry, TheJobsApiQuery, TheJobsApiUsage } from './thejobsapi.types';

/** Up to this many jobs a search, shared by its countries (5 countries: 20 each). */
export const THEJOBSAPI_JOBS = 100;
/**
 * A text search can give a short (even empty) page while there is more: we follow the cursor at
 * most this many times a country, so one search uses at most this many requests a country.
 */
export const THEJOBSAPI_CALLS = 3;

/** Where each country stopped: "More jobs" goes on from there. */
type Cursors = Partial<Record<TheJobsApiCountry, string>>;

/** One country's part of a search. */
interface CountryRun {
  calls: number;
  jobs: UsableJob[];
  cursor: string | null;
}

/** The cursors of an earlier run, read back from the run history. */
export function readCursors(text: string | null): Cursors {
  if (!text) return {};
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

/** Whether a job passes the filters The Jobs API can't apply itself. */
export function keeps(job: UsableJob, input: SyncJobsInput, now: Date): boolean {
  const title = job.title.toLowerCase();
  const skip = (input.excludeTitles ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean);
  if (skip.some((word) => title.includes(word))) return false;
  // "Posted" is the posting date; The Jobs API's window is when it first saw the job.
  if (job.date_posted) {
    const posted = new Date(job.date_posted).getTime();
    if (posted < now.getTime() - input.maxAgeDays * 24 * 60 * 60 * 1000) return false;
  }
  // Only pay we can read (dollars or euros a year) is compared; a job without it stays.
  if (input.minSalaryEur) {
    const { min, max } = yearlyUsd(job.salary);
    const top = max ?? min;
    if (top !== null && top < input.minSalaryEur * EUR_TO_USD) return false;
  }
  return true;
}

/**
 * Imports jobs from The Jobs API with the user's own key. It has jobs in five countries only (the
 * US, Canada, the UK, Australia and Germany): the search asks each of those you picked, or all
 * five when you picked none, for up to 100 jobs in all. Each call is one request of the user's
 * plan and each job one job; what is left is shown in Settings.
 */
@Injectable()
export class TheJobsApiSyncService {
  private readonly logger = new Logger(TheJobsApiSyncService.name);

  constructor(
    private readonly client: TheJobsApiClient,
    private readonly keys: ApiKeysService,
    private readonly jobs: JobsService,
    private readonly prisma: PrismaService,
  ) {}

  async sync(
    input: SyncJobsInput,
    options: { userId: number; savedSearchId?: number; scheduled?: boolean },
  ): Promise<SyncJobsResult> {
    const { userId } = options;
    const key = await this.keys.secret(userId, 'THEJOBSAPI');
    if (!key) {
      throw apiError(
        BadRequestException,
        'THEJOBSAPI_KEY_MISSING',
        'Add your The Jobs API key in Settings > API keys first.',
      );
    }
    const searchKey = simpleSearchKey(ImportSource.THEJOBSAPI, input);
    const resuming = input.resume ? await this.resumePoint(searchKey, userId) : null;
    const startedAt = new Date();
    const countries = resuming
      ? (Object.keys(resuming) as TheJobsApiCountry[])
      : searchCountries(input.countryCodes);
    const perCountry = Math.max(1, Math.floor(THEJOBSAPI_JOBS / Math.max(1, countries.length)));
    const base = this.query(input, countries, perCountry);

    const usage: TheJobsApiUsage = { jobsLeft: null, requestsLeft: null };
    const runs: CountryRun[] = [];
    const cursors: Cursors = {};
    let firstError: Error | null = null;
    for (const country of countries) {
      try {
        const run = await this.searchCountry(
          { ...base, country, cursor: resuming?.[country] ?? null },
          key,
          usage,
        );
        runs.push(run);
        if (run.cursor) cursors[country] = run.cursor;
      } catch (error) {
        // A country the plan doesn't include is skipped; anything else stops the search.
        if (apiCodeOf(error) !== 'THEJOBSAPI_COUNTRY_NOT_IN_PLAN') throw error;
        firstError ??= error as Error;
      }
    }
    await this.keys.noteTheJobsApi(userId, usage);
    if (runs.length === 0 && firstError) throw firstError;

    const found = [
      ...new Map(runs.flatMap((run) => run.jobs).map((job) => [job.id, job])).values(),
    ];
    const wanted = found.filter((job) => keeps(job, input, startedAt));
    const saved = await this.jobs.upsertMany(
      wanted.map((job) => mapTheJobsApiJob(job, startedAt)),
      userId,
      { maxAgeDays: input.maxAgeDays, now: startedAt, languages: input.languages },
    );
    const hasMore = Object.keys(cursors).length > 0;
    const result: SyncJobsResult = {
      pages: runs.reduce((sum, run) => sum + run.calls, 0),
      fetched: found.length,
      created: saved.created,
      updated: saved.updated,
      merged: saved.merged ?? 0,
      totalAvailable: null,
      hasMore,
      creditsRemaining: usage.jobsLeft,
      creditsCharged: 0,
      jobsAlreadyPaid: 0,
      newSince: null,
      resumed: input.resume,
      warnings: [],
    };
    await recordRun(this.prisma, ImportSource.THEJOBSAPI, input, result, {
      startedAt,
      ...options,
      nextCursor: hasMore ? JSON.stringify(cursors) : null,
    });
    this.logger.log(
      `The Jobs API: ${countries.join(',')}, ${result.pages} request(s), ${found.length} jobs (${result.created} new)`,
    );
    return result;
  }

  /** The filters every country of the search shares. */
  private query(
    input: SyncJobsInput,
    countries: TheJobsApiCountry[],
    limit: number,
  ): Omit<TheJobsApiQuery, 'country'> {
    // A city only makes sense in one country.
    const city = countries.length === 1 ? (input.locations?.[0]?.trim() ?? '') : '';
    return {
      title: titleQuery(input.titles),
      city: city || null,
      remote: input.remoteOnly,
      employmentTypes: employmentTypes(input.employmentTypes),
      skills: (input.skills ?? []).map((s) => s.trim()).filter(Boolean),
      window: windowOf(input.maxAgeDays),
      limit,
    };
  }

  /** One country: pages until it has its share of jobs, the cursor ends, or 3 calls are made. */
  private async searchCountry(
    query: TheJobsApiQuery,
    key: string,
    usage: TheJobsApiUsage,
  ): Promise<CountryRun> {
    const run: CountryRun = { calls: 0, jobs: [], cursor: query.cursor ?? null };
    let current = query;
    do {
      let answer;
      try {
        answer = await this.client.search({ ...current, cursor: run.cursor }, key);
      } catch (error) {
        // A city The Jobs API doesn't know: search the whole country instead.
        if (!(error instanceof UnknownPlaceError)) throw error;
        current = { ...current, city: null };
        answer = await this.client.search({ ...current, cursor: run.cursor }, key);
        run.calls += 1;
      }
      run.calls += 1;
      usage.jobsLeft = answer.usage.jobsLeft ?? usage.jobsLeft;
      usage.requestsLeft = answer.usage.requestsLeft ?? usage.requestsLeft;
      run.jobs.push(...(answer.body.jobs ?? []).filter(isUsable));
      run.cursor = answer.body.next_cursor ?? null;
    } while (run.cursor && run.jobs.length < query.limit && run.calls < THEJOBSAPI_CALLS);
    return run;
  }

  // A cursor belongs to the key that fetched it, so you only continue your own imports.
  private async resumePoint(searchKey: string, userId: number): Promise<Cursors> {
    const last = await this.prisma.syncRun.findFirst({
      where: { searchKey, userId },
      orderBy: { id: 'desc' },
    });
    const cursors = readCursors(last?.complete === false ? last.nextCursor : null);
    if (Object.keys(cursors).length === 0) {
      throw apiError(
        BadRequestException,
        'NOTHING_TO_CONTINUE',
        'Nothing to continue: the last import of this search already fetched every page.',
      );
    }
    return cursors;
  }
}
