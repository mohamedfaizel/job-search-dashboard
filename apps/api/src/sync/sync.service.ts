import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { AdzunaSyncService } from '../adzuna/adzuna-sync.service';
import { ApiKeysService } from '../api-keys/api-keys.service';
import { ArbeitnowSyncService } from '../arbeitnow/arbeitnow-sync.service';
import { ArbeitsagenturSyncService } from '../arbeitsagentur/arbeitsagentur-sync.service';
import { apiError } from '../common/api-error';
import { CompanyBoardsSyncService } from '../company-boards/company-boards-sync.service';
import { ImportSource } from '../generated/prisma/enums';
import { JobHunterClient } from '../jobhunter/jobhunter.client';
import { mapJobHunterJob } from '../jobhunter/jobhunter.mapper';
import type { JobHunterSearchRequest } from '../jobhunter/jobhunter.types';
import { JobsService } from '../jobs/jobs.service';
import { JSearchSyncService } from '../jsearch/jsearch-sync.service';
import { apiCodeOf } from '../jsearch/jsearch.client';
import { KeyPoolService } from '../key-pool/key-pool.service';
import { PrismaService } from '../prisma/prisma.service';
import { EUR_TO_USD } from '../salary/salary';
import { TheJobsApiSyncService } from '../thejobsapi/thejobsapi-sync.service';
import { byCoverage } from './coverage';
import { lookedBackFarEnough } from './record-run';
import type { SyncJobsResult } from './sync.input';
import { SyncJobsInput } from './sync.input';

/**
 * Start an incremental run this long before the previous one started, so a posting
 * JobHunter indexed while that run was in progress is not missed. The overlap is free:
 * JobHunter doesn't charge twice for a job in the same month, and the upsert skips it.
 */
const OVERLAP_MS = 60 * 60 * 1000;

/**
 * Phrases a German ad uses when it needs fluent German. JobHunter matches every word of a phrase,
 * in any order, so each one names Deutschkenntnisse itself to avoid skipping English ads.
 */
const FLUENT_GERMAN_PHRASES = [
  'fließende Deutschkenntnisse',
  'fließenden Deutschkenntnissen',
  'fliessende Deutschkenntnisse',
  'verhandlungssichere Deutschkenntnisse',
  'verhandlungssicheren Deutschkenntnissen',
  'sehr gute Deutschkenntnisse',
  'sehr guten Deutschkenntnissen',
  'Deutschkenntnisse C1',
  'Deutschkenntnisse C2',
];

/** The same search always gets the same key, whatever the order or case of its terms. */
function searchKey(input: SyncJobsInput): string {
  const norm = (list: string[] | undefined) =>
    [...new Set((list ?? []).map((s) => s.trim().toLowerCase()).filter(Boolean))].sort((a, b) =>
      a.localeCompare(b),
    );
  const locations = norm(input.locations);
  const languages = norm(input.languages);
  const excludeTitles = norm(input.excludeTitles);
  const employmentTypes = norm(input.employmentTypes);
  // Each filter goes in only when set, so searches from before it existed keep their key.
  return JSON.stringify({
    titles: norm(input.titles),
    skills: norm(input.skills),
    countries: norm(input.countryCodes),
    ...(locations.length ? { locations } : {}),
    ...(languages.length ? { languages } : {}),
    ...(input.skipFluentGerman ? { skipFluentGerman: true } : {}),
    ...(input.remoteOnly ? { remoteOnly: true } : {}),
    ...(excludeTitles.length ? { excludeTitles } : {}),
    ...(employmentTypes.length ? { employmentTypes } : {}),
    ...(input.minSalaryEur ? { minSalaryEur: input.minSalaryEur } : {}),
  });
}

/** JobHunter's date-time format: "2026-10-26 14:05:00" in UTC. */
function toJobHunterTime(date: Date): string {
  return date.toISOString().slice(0, 19).replace('T', ' ');
}

/** The search filters, without paging. Every page of a run sends the same ones. */
function toFilters(input: SyncJobsInput, discoveredAtGte: string | null): JobHunterSearchRequest {
  const unknown = [
    ...(input.languages?.length ? ['language'] : []),
    ...(input.employmentTypes?.length ? ['employment_type'] : []),
  ];
  return {
    job_title_or: input.titles,
    posted_at_max_age_days: input.maxAgeDays,
    ...(input.skills?.length ? { skills_or: input.skills } : {}),
    ...(input.countryCodes?.length
      ? { job_country_code_or: input.countryCodes.map((c) => c.toUpperCase()) }
      : {}),
    ...(input.locations?.length ? { job_location_or: input.locations } : {}),
    ...(input.languages?.length
      ? { language_or: input.languages.map((l) => l.toLowerCase()) }
      : {}),
    ...(input.skipFluentGerman ? { description_not: FLUENT_GERMAN_PHRASES } : {}),
    ...(input.remoteOnly ? { remote: true } : {}),
    ...(input.excludeTitles?.length ? { job_title_not: input.excludeTitles } : {}),
    ...(input.employmentTypes?.length ? { employment_type_or: input.employmentTypes } : {}),
    ...(input.minSalaryEur ? { min_salary_usd: Math.round(input.minSalaryEur * EUR_TO_USD) } : {}),
    // Most postings have no language or job type yet; dropping them all would hide good jobs.
    ...(unknown.length ? { include_unknown: unknown } : {}),
    ...(discoveredAtGte ? { discovered_at_gte: discoveredAtGte } : {}),
    // Newest first is the only order JobHunter supports; it keeps the cursor stable.
    order_by: [{ field: 'posted_at', desc: true }],
  };
}

/** Who runs an import (their token pays), and for which saved search. */
export interface SyncOptions {
  userId: number;
  savedSearchId?: number;
  scheduled?: boolean;
}

/** Where a run starts: a fresh search, an "only new" window, or an earlier run's cursor. */
interface StartPoint {
  startedAt: Date;
  newSince: Date | null;
  discoveredAtGte: string | null;
  cursor: string | null;
}

/** Pulls postings from JobHunter page by page and saves them. */
@Injectable()
export class SyncService {
  private readonly logger = new Logger(SyncService.name);

  constructor(
    private readonly jobHunter: JobHunterClient,
    private readonly jobs: JobsService,
    private readonly prisma: PrismaService,
    private readonly arbeitsagentur: ArbeitsagenturSyncService,
    private readonly companyBoards: CompanyBoardsSyncService,
    private readonly keys: ApiKeysService,
    private readonly pool: KeyPoolService,
    private readonly jsearch: JSearchSyncService,
    private readonly adzuna: AdzunaSyncService,
    private readonly arbeitnow: ArbeitnowSyncService,
    private readonly theJobsApi: TheJobsApiSyncService,
  ) {}

  async sync(input: SyncJobsInput, options: SyncOptions): Promise<SyncJobsResult> {
    const extra = (input.extraSources ?? []).filter((source) => source !== input.source);
    // Only the boards that have jobs in the countries you picked run: no German jobs for Bahrain.
    const { run, warnings } = byCoverage([input.source, ...new Set(extra)], input.countryCodes);
    const [main, ...rest] = run;
    if (main === undefined) {
      throw apiError(
        BadRequestException,
        'NO_BOARD_FOR_COUNTRY',
        'None of your job boards covers this country. Searching without a key only covers Germany and nearby countries.',
      );
    }
    const fitting = Object.assign(new SyncJobsInput(), input, { source: main, extraSources: rest });
    const result =
      rest.length > 0 && !input.resume
        ? await this.syncEverywhere(fitting, run, options)
        : await this.syncOne(fitting, options);
    result.warnings.push(...warnings);
    return result;
  }

  /** One import from one place. */
  private async syncOne(input: SyncJobsInput, options: SyncOptions): Promise<SyncJobsResult> {
    // The free German job board has its own, simpler import (no credits, no cursor).
    if (input.source === ImportSource.ARBEITSAGENTUR) {
      return this.arbeitsagentur.sync(input, options);
    }
    if (input.source === ImportSource.COMPANY_BOARDS) {
      return this.companyBoards.sync(input, options);
    }
    // JSearch: the user's own key, one page (10 jobs, 1 request) per run.
    if (input.source === ImportSource.JSEARCH) {
      return this.jsearch.sync(input, options);
    }
    // The Jobs API: the user's own key, up to 100 jobs a search in its five countries.
    if (input.source === ImportSource.THEJOBSAPI) {
      return this.theJobsApi.sync(input, options);
    }
    if (input.source === ImportSource.ADZUNA || input.source === ImportSource.ARBEITNOW) {
      if (input.resume) {
        throw apiError(
          BadRequestException,
          'NOTHING_TO_CONTINUE',
          'Nothing to continue: this import always reads everything in one go.',
        );
      }
      return input.source === ImportSource.ADZUNA
        ? this.adzuna.sync(input, options)
        : this.arbeitnow.sync(input, options);
    }
    // Each user pays with their own token (Settings > API keys), or one lent from the Key pool.
    const found = await this.keys.jobHunterToken(options.userId);
    if (!found) {
      throw apiError(
        BadRequestException,
        'JOBHUNTER_TOKEN_MISSING',
        'Add your JobHunter token in Settings > API keys first.',
      );
    }
    const { token, poolKeyId } = found;
    let { pageSize, maxPages } = input;
    // Credits set aside on a lent key, and what the run really spent: settled in `finally`,
    // also when a page fails halfway, so every credit spent is counted.
    let reserved = 0;
    const spent = { charged: 0, left: null as number | null };
    if (poolKeyId !== null) {
      // A lent key may spend at most the per-user limit: set aside what this run may cost (at
      // most one credit per job) and cut the run down to that.
      const left = await this.pool.reserve(poolKeyId, pageSize * maxPages);
      reserved = left;
      if (left <= 0) {
        throw apiError(
          BadRequestException,
          'POOL_LIMIT_REACHED',
          'You used all credits of the token from the admin. Ask for more or add your own.',
        );
      }
      pageSize = Math.min(pageSize, left);
      maxPages = Math.max(1, Math.min(maxPages, Math.floor(left / pageSize)));
    }
    try {
      const key = searchKey(input);
      const start = input.resume
        ? await this.resumePoint(key, options.userId)
        : await this.freshStart(key, input, options.userId);

      const result: SyncJobsResult = {
        pages: 0,
        fetched: 0,
        created: 0,
        updated: 0,
        totalAvailable: null,
        hasMore: false,
        creditsRemaining: null,
        creditsCharged: 0,
        jobsAlreadyPaid: 0,
        newSince: start.newSince,
        resumed: input.resume,
        warnings: [],
      };

      const filters = toFilters(input, start.discoveredAtGte);
      let cursor = start.cursor;
      do {
        const page = await this.jobHunter.searchJobs(
          {
            ...filters,
            limit: pageSize,
            include_total_results: result.pages === 0,
            ...(cursor ? { cursor } : {}),
          },
          token,
        );

        const saved = await this.jobs.upsertMany(page.data.map(mapJobHunterJob), options.userId, {
          maxAgeDays: input.maxAgeDays,
          languages: input.languages,
        });
        result.pages += 1;
        result.fetched += page.data.length;
        result.created += saved.created;
        result.updated += saved.updated;
        result.merged = (result.merged ?? 0) + (saved.merged ?? 0);
        result.totalAvailable ??= page.metadata.total_results;
        result.creditsRemaining = page.metadata.credits_remaining;
        result.creditsCharged += page.metadata.credits_charged;
        spent.charged = result.creditsCharged;
        spent.left = page.metadata.credits_remaining;
        result.jobsAlreadyPaid += page.metadata.jobs_already_paid;
        cursor = page.metadata.next_cursor;
      } while (cursor && result.pages < maxPages);

      result.hasMore = cursor !== null;
      if (poolKeyId === null) {
        await this.keys.noteCredits(options.userId, 'JOBHUNTER', result.creditsRemaining);
      }

      // Remember the run. Only a complete one (no pages left unfetched) moves the "only new"
      // starting point forward; an incomplete one keeps its cursor so it can be continued.
      await this.prisma.syncRun.create({
        data: {
          searchKey: key,
          input: {
            titles: input.titles,
            skills: input.skills ?? [],
            countryCodes: input.countryCodes ?? [],
            locations: input.locations ?? [],
            languages: input.languages ?? [],
            skipFluentGerman: input.skipFluentGerman,
            remoteOnly: input.remoteOnly,
            excludeTitles: input.excludeTitles ?? [],
            employmentTypes: input.employmentTypes ?? [],
            minSalaryEur: input.minSalaryEur ?? null,
            maxAgeDays: input.maxAgeDays,
            pageSize: input.pageSize,
            maxPages: input.maxPages,
            onlyNew: input.onlyNew,
            resume: input.resume,
          },
          // A continued run belongs to the window of the run it continues.
          startedAt: start.startedAt,
          complete: !result.hasMore,
          fetched: result.fetched,
          created: result.created,
          updated: result.updated,
          creditsCharged: result.creditsCharged,
          jobsAlreadyPaid: result.jobsAlreadyPaid,
          nextCursor: cursor,
          discoveredAtGte: start.discoveredAtGte,
          savedSearchId: options.savedSearchId ?? null,
          scheduled: options.scheduled ?? false,
          userId: options.userId,
        },
      });

      this.logger.log(
        `Synced ${result.fetched} jobs (${result.created} new, ${result.updated} already saved) in ${result.pages} page(s)`,
      );
      return result;
    } finally {
      if (poolKeyId !== null) {
        await this.pool.settle(poolKeyId, reserved, spent.charged, spent.left);
      }
    }
  }

  /**
   * One run of a search that looks in several places: each place in turn, as its own import.
   * A place that fails (no key, no credits, down) is skipped and named; the others still run.
   * Only when every place fails does the run fail, with the first place's error.
   */
  private async syncEverywhere(
    input: SyncJobsInput,
    sources: ImportSource[],
    options: SyncOptions,
  ): Promise<SyncJobsResult> {
    const total: SyncJobsResult = {
      pages: 0,
      fetched: 0,
      created: 0,
      updated: 0,
      merged: 0,
      totalAvailable: null,
      hasMore: false,
      creditsRemaining: null,
      creditsCharged: 0,
      jobsAlreadyPaid: 0,
      newSince: null,
      resumed: false,
      warnings: [],
      bySource: [],
    };
    let firstError: unknown = null;
    for (const source of sources) {
      try {
        const result = await this.syncOne(
          Object.assign(new SyncJobsInput(), input, { source, extraSources: [] }),
          options,
        );
        total.pages += result.pages;
        total.fetched += result.fetched;
        total.created += result.created;
        total.updated += result.updated;
        total.merged = (total.merged ?? 0) + (result.merged ?? 0);
        total.creditsCharged += result.creditsCharged;
        total.jobsAlreadyPaid += result.jobsAlreadyPaid;
        total.creditsRemaining = result.creditsRemaining ?? total.creditsRemaining;
        total.hasMore ||= result.hasMore;
        total.warnings.push(...result.warnings);
        total.bySource?.push({
          source,
          fetched: result.fetched,
          created: result.created,
          merged: result.merged ?? 0,
          skipped: null,
          hasMore: result.hasMore,
        });
      } catch (error) {
        firstError ??= error;
        total.bySource?.push({
          source,
          fetched: 0,
          created: 0,
          merged: 0,
          skipped: apiCodeOf(error) ?? 'SOURCE_DOWN',
          hasMore: false,
        });
      }
    }
    if (total.bySource?.every((count) => count.skipped !== null)) throw firstError;
    return total;
  }

  private async freshStart(key: string, input: SyncJobsInput, userId: number): Promise<StartPoint> {
    const newSince = input.onlyNew
      ? await this.lastCompleteRunStart(key, userId, input.maxAgeDays)
      : null;
    return {
      startedAt: new Date(),
      newSince,
      discoveredAtGte: newSince ? toJobHunterTime(new Date(newSince.getTime() - OVERLAP_MS)) : null,
      cursor: null,
    };
  }

  // A cursor belongs to the token that fetched it, so you only continue your own imports.
  private async resumePoint(key: string, userId: number): Promise<StartPoint> {
    const last = await this.prisma.syncRun.findFirst({
      where: { searchKey: key, userId },
      orderBy: { id: 'desc' },
    });
    if (!last || last.complete || !last.nextCursor) {
      throw apiError(
        BadRequestException,
        'NOTHING_TO_CONTINUE',
        'Nothing to continue: the last import of this search already fetched every page.',
      );
    }
    return {
      startedAt: last.startedAt,
      newSince: last.discoveredAtGte
        ? new Date(`${last.discoveredAtGte.replace(' ', 'T')}Z`)
        : null,
      discoveredAtGte: last.discoveredAtGte,
      cursor: last.nextCursor,
    };
  }

  private async lastCompleteRunStart(
    key: string,
    userId: number,
    maxAgeDays: number,
  ): Promise<Date | null> {
    const run = await this.prisma.syncRun.findFirst({
      where: { searchKey: key, complete: true, userId },
      orderBy: { startedAt: 'desc' },
      select: { startedAt: true, input: true },
    });
    return run && lookedBackFarEnough(run.input, maxAgeDays) ? run.startedAt : null;
  }
}
