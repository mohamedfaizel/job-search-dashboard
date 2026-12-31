import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { apiError } from '../common/api-error';
import { ImportSource } from '../generated/prisma/enums';
import type { MappedJob } from '../jobhunter/jobhunter.mapper';
import { JobsService, otherLanguage } from '../jobs/jobs.service';
import { tooOld } from '../jobs/twins';
import { PrismaService } from '../prisma/prisma.service';
import { lookedBackFarEnough } from '../sync/record-run';
import type { SyncJobsInput, SyncJobsResult } from '../sync/sync.input';
import { fitsWords } from '../sync/word-match';
import { ArbeitsagenturClient } from './arbeitsagentur.client';
import { baExternalId, isUsable, mapArbeitsagenturJob } from './arbeitsagentur.mapper';
import type { BaDetail } from './arbeitsagentur.types';

const DAY_MS = 24 * 60 * 60 * 1000;
/** The board returns at most 100 listings a page. */
const BA_MAX_PAGE_SIZE = 100;
/** Full ads are fetched this many at a time, to be kind to a free public service. */
const DETAIL_PARALLEL = 5;
const PAUSE_MS = 250;

const wait = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

/** The search key of this source: an import with the same input resumes and dedups together. */
export function arbeitsagenturKey(input: SyncJobsInput): string {
  const norm = (list: string[] | undefined) =>
    [...new Set((list ?? []).map((s) => s.trim().toLowerCase()).filter(Boolean))].sort((a, b) =>
      a.localeCompare(b),
    );
  return JSON.stringify({
    source: ImportSource.ARBEITSAGENTUR,
    titles: norm(input.titles),
    locations: norm(input.locations),
    ...(input.remoteOnly ? { remoteOnly: true } : {}),
    ...(norm(input.languages).length ? { languages: norm(input.languages) } : {}),
    ...(norm(input.employmentTypes).length ? { employmentTypes: norm(input.employmentTypes) } : {}),
  });
}

/** The board's work-time filter from our job types: full-time, part-time and home office. */
export function workTimeFilter(input: SyncJobsInput): ('vz' | 'tz' | 'ho')[] {
  const types = input.employmentTypes ?? [];
  return [
    ...(types.includes('full-time') ? (['vz'] as const) : []),
    ...(types.includes('part-time') ? (['tz'] as const) : []),
    ...(input.remoteOnly ? (['ho'] as const) : []),
  ];
}

/**
 * Imports jobs from the Federal Employment Agency's job board. It has no credits, so a run costs
 * nothing; it only needs to be gentle. Jobs already saved are not fetched again.
 */
@Injectable()
export class ArbeitsagenturSyncService {
  private readonly logger = new Logger(ArbeitsagenturSyncService.name);

  constructor(
    private readonly client: ArbeitsagenturClient,
    private readonly jobs: JobsService,
    private readonly prisma: PrismaService,
  ) {}

  async sync(
    input: SyncJobsInput,
    options: { userId?: number; savedSearchId?: number; scheduled?: boolean } = {},
  ): Promise<SyncJobsResult> {
    const key = arbeitsagenturKey(input);
    const resuming = input.resume ? await this.resumePoint(key, options.userId) : null;
    const startedAt = resuming?.startedAt ?? new Date();
    const newSince = resuming
      ? resuming.newSince
      : input.onlyNew
        ? await this.lastCompleteRunStart(key, input.maxAgeDays, options.userId)
        : null;
    // With "only new", ask for the days since the last run (and one day more for the overlap).
    const days = newSince
      ? Math.min(
          input.maxAgeDays,
          Math.max(1, Math.ceil((Date.now() - newSince.getTime()) / DAY_MS) + 1),
        )
      : input.maxAgeDays;
    const size = Math.min(input.pageSize, BA_MAX_PAGE_SIZE);
    // One search per job title and place: the board reads "Frontend Developer React Developer"
    // as one long phrase, so two titles in one search find too few jobs.
    const titles = input.titles.map((t) => t.trim()).filter(Boolean);
    const places = (input.locations?.length ? input.locations : [undefined]).flatMap((where) =>
      (titles.length ? titles : ['']).map((what) => ({ what, where })),
    );
    const workTime = workTimeFilter(input);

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
      newSince,
      resumed: input.resume,
      warnings: [],
    };

    // Pages are counted across all the searches.
    let page = resuming?.nextPage ?? 1;
    let placeIndex = resuming?.placeIndex ?? 0;
    let detailsFailed = 0;
    let more = false;
    while (placeIndex < places.length && result.pages < input.maxPages) {
      if (result.pages > 0) await wait(PAUSE_MS);
      const place = places[placeIndex];
      const found = await this.client.search({
        what: place?.what ?? '',
        where: place?.where,
        days,
        page,
        size,
        ...(workTime.length ? { workTime } : {}),
      });
      const listings = (found.stellenangebote ?? []).filter(isUsable);
      const total = Number(found.maxErgebnisse ?? 0);
      result.pages += 1;
      result.fetched += listings.length;
      // Every page of a place repeats its total, so count it once.
      if (page === 1)
        result.totalAvailable = (result.totalAvailable ?? 0) + (Number.isFinite(total) ? total : 0);

      const skip = new Set(
        input.excludeTitles?.map((t) => t.trim().toLowerCase()).filter(Boolean) ?? [],
      );
      const wanted = listings.filter(
        (l) => ![...skip].some((word) => l.titel.toLowerCase().includes(word)),
      );
      const saved = await this.save(wanted, options.userId, input);
      result.created += saved.created;
      result.updated += saved.updated;
      result.merged = (result.merged ?? 0) + saved.merged;
      detailsFailed += saved.detailsFailed;

      const morePages = page * size < total && listings.length > 0;
      if (morePages) {
        page += 1;
      } else {
        placeIndex += 1;
        page = 1;
      }
      more = placeIndex < places.length;
    }
    result.hasMore = more;

    if (detailsFailed > 0) {
      this.logger.warn(
        `Could not read the full ad of ${detailsFailed} job(s); they were saved without a description`,
      );
    }

    await this.prisma.syncRun.create({
      data: {
        searchKey: key,
        input: {
          source: ImportSource.ARBEITSAGENTUR,
          titles: input.titles,
          skills: [],
          countryCodes: [],
          locations: input.locations ?? [],
          languages: input.languages ?? [],
          skipFluentGerman: false,
          remoteOnly: input.remoteOnly,
          excludeTitles: input.excludeTitles ?? [],
          employmentTypes: input.employmentTypes ?? [],
          minSalaryEur: null,
          maxAgeDays: input.maxAgeDays,
          pageSize: input.pageSize,
          maxPages: input.maxPages,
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
        // Where "Continue" picks up: "<place number>:<page>".
        nextCursor: result.hasMore ? `${placeIndex}:${page}` : null,
        discoveredAtGte: newSince ? newSince.toISOString() : null,
        savedSearchId: options.savedSearchId ?? null,
        scheduled: options.scheduled ?? false,
        userId: options.userId ?? null,
      },
    });

    this.logger.log(
      `Arbeitsagentur: ${result.fetched} listings (${result.created} new, ${result.updated} already saved)`,
    );
    return result;
  }

  /**
   * Saves the listings we don't have yet, with their full ad, and puts them all on the user's
   * list. "created" counts the ones new to that list: not the jobs you deleted (they never come
   * back), and not the ones that don't fit your title words or skills.
   */
  private async save(
    all: Parameters<typeof mapArbeitsagenturJob>[0][],
    userId: number | undefined,
    input: Pick<SyncJobsInput, 'maxAgeDays' | 'languages' | 'titles' | 'skills'>,
  ): Promise<{ created: number; updated: number; merged: number; detailsFailed: number }> {
    const { maxAgeDays, languages } = input;
    const removed = new Set(userId === undefined ? [] : await this.jobs.removedIds(userId));
    const listings = all.filter((l) => !removed.has(baExternalId(l.refnr)));
    if (listings.length === 0) return { created: 0, updated: 0, merged: 0, detailsFailed: 0 };
    const known = await this.prisma.job.findMany({
      where: { externalId: { in: listings.map((l) => baExternalId(l.refnr)) } },
      select: {
        id: true,
        externalId: true,
        title: true,
        description: true,
        postedAt: true,
        language: true,
        listedFor: { where: { userId: userId ?? -1 }, select: { userId: true } },
      },
    });
    const knownIds = new Set(known.map((job) => job.externalId));
    const skills = input.skills ?? [];
    // Without skills, a title that doesn't fit never will, so its full ad isn't fetched at all.
    const unseen = listings.filter((l) => !knownIds.has(baExternalId(l.refnr)));
    const fresh = unseen.filter(
      (l) => skills.length > 0 || fitsWords({ title: l.titel }, input.titles, skills),
    );
    // Saved before (maybe by someone else) but not on this user's list yet.
    // Only a job still young enough goes on this list.
    const now = new Date();
    const notMine =
      userId === undefined
        ? []
        : known.filter(
            (job) =>
              job.listedFor.length === 0 &&
              !tooOld(job, maxAgeDays, now) &&
              !otherLanguage(job.language, languages) &&
              fitsWords(job, input.titles, skills),
          );
    if (userId !== undefined)
      await this.jobs.list(
        userId,
        notMine.map((job) => job.id),
      );

    let detailsFailed = 0;
    const mapped: MappedJob[] = [];
    for (let i = 0; i < fresh.length; i += DETAIL_PARALLEL) {
      const batch = fresh.slice(i, i + DETAIL_PARALLEL);
      const details = await Promise.all(
        batch.map((listing) =>
          this.client.detail(listing.refnr).catch((): BaDetail | null => {
            detailsFailed += 1;
            return null;
          }),
        ),
      );
      batch.forEach((listing, index) => {
        mapped.push(mapArbeitsagenturJob(listing, details[index] ?? null));
      });
      if (i + DETAIL_PARALLEL < fresh.length) await wait(PAUSE_MS);
    }
    const fitting = mapped.filter((m) => fitsWords(m.job, input.titles, skills));
    const saved = await this.jobs.upsertMany(fitting, userId, { maxAgeDays, now, languages });
    const merged = saved.merged ?? 0;
    const left = (saved.tooOld ?? 0) + (saved.otherLanguage ?? 0);
    const created = fitting.length + notMine.length - merged - left;
    return {
      created,
      updated: Math.max(0, listings.length - created - merged - (unseen.length - fitting.length)),
      merged,
      detailsFailed,
    };
  }

  // Only your own runs: someone else's search for the same title is not your starting point.
  private async resumePoint(key: string, userId?: number) {
    const last = await this.prisma.syncRun.findFirst({
      where: { searchKey: key, userId: userId ?? null },
      orderBy: { id: 'desc' },
    });
    if (!last || last.complete || !last.nextCursor) {
      throw apiError(
        BadRequestException,
        'NOTHING_TO_CONTINUE',
        'Nothing to continue: the last import of this search already fetched every page.',
      );
    }
    const [place, page] = last.nextCursor.split(':').map(Number);
    return {
      startedAt: last.startedAt,
      newSince: last.discoveredAtGte ? new Date(last.discoveredAtGte) : null,
      placeIndex: place ?? 0,
      nextPage: page ?? 1,
    };
  }

  private async lastCompleteRunStart(
    key: string,
    maxAgeDays: number,
    userId?: number,
  ): Promise<Date | null> {
    const run = await this.prisma.syncRun.findFirst({
      where: { searchKey: key, complete: true, userId: userId ?? null },
      orderBy: { startedAt: 'desc' },
      select: { startedAt: true, input: true },
    });
    return run && lookedBackFarEnough(run.input, maxAgeDays) ? run.startedAt : null;
  }
}
