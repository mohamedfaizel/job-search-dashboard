import type { ImportSource } from '../generated/prisma/enums';
import type { PrismaService } from '../prisma/prisma.service';
import type { SyncJobsInput, SyncJobsResult } from './sync.input';

/** The search key of a source that is searched by titles and places only. */
export function simpleSearchKey(source: ImportSource, input: SyncJobsInput): string {
  const norm = (list: string[] | undefined) =>
    [...new Set((list ?? []).map((s) => s.trim().toLowerCase()).filter(Boolean))].sort((a, b) =>
      a.localeCompare(b),
    );
  return JSON.stringify({
    source,
    titles: norm(input.titles),
    locations: norm(input.locations),
    countries: norm(input.countryCodes),
    days: input.maxAgeDays,
    ...(input.remoteOnly ? { remoteOnly: true } : {}),
    ...(norm(input.languages).length ? { languages: norm(input.languages) } : {}),
    ...(norm(input.excludeTitles).length ? { excludeTitles: norm(input.excludeTitles) } : {}),
    ...(norm(input.employmentTypes).length ? { employmentTypes: norm(input.employmentTypes) } : {}),
  });
}

/**
 * Writes one import into the history (Add jobs › Import history). With `nextCursor` the import
 * has more to fetch, and "More jobs" goes on from there.
 */
export async function recordRun(
  prisma: PrismaService,
  source: ImportSource,
  input: SyncJobsInput,
  result: SyncJobsResult,
  run: {
    startedAt: Date;
    userId: number;
    savedSearchId?: number;
    scheduled?: boolean;
    nextCursor?: string | null;
  },
): Promise<void> {
  await prisma.syncRun.create({
    data: {
      searchKey: simpleSearchKey(source, input),
      input: {
        source,
        titles: input.titles,
        skills: [],
        countryCodes: input.countryCodes ?? [],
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
      startedAt: run.startedAt,
      complete: !run.nextCursor,
      fetched: result.fetched,
      created: result.created,
      updated: result.updated,
      creditsCharged: 0,
      jobsAlreadyPaid: 0,
      nextCursor: run.nextCursor ?? null,
      discoveredAtGte: null,
      savedSearchId: run.savedSearchId ?? null,
      scheduled: run.scheduled ?? false,
      userId: run.userId,
    },
  });
}

/** The result of an import that read everything in one go: no pages left, no credits. */
export function doneResult(
  pages: number,
  fetched: number,
  saved: { created: number; updated: number; merged?: number },
  warnings: string[] = [],
): SyncJobsResult {
  return {
    pages,
    fetched,
    created: saved.created,
    updated: saved.updated,
    merged: saved.merged ?? 0,
    totalAvailable: null,
    hasMore: false,
    creditsRemaining: null,
    creditsCharged: 0,
    jobsAlreadyPaid: 0,
    newSince: null,
    resumed: false,
    warnings,
  };
}

/**
 * Whether an earlier run looked back at least `maxAgeDays` days, read from its saved input. "Only
 * new" starts from such a run; after a run with a shorter "Posted" window, a longer one must look
 * back the whole way, or "last 30 days" would quietly give only the last few days.
 */
export function lookedBackFarEnough(input: unknown, maxAgeDays: number): boolean {
  const days =
    input && typeof input === 'object' ? (input as { maxAgeDays?: unknown }).maxAgeDays : null;
  return typeof days === 'number' && days >= maxAgeDays;
}
