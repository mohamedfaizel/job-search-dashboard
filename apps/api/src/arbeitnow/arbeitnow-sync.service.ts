import { Injectable, Logger } from '@nestjs/common';
import { fitsSearch, mapPosting } from '../company-boards/company-boards.mapper';
import type { BoardPosting } from '../company-boards/company-boards.types';
import { ImportSource, JobSource } from '../generated/prisma/enums';
import { JobsService } from '../jobs/jobs.service';
import { PrismaService } from '../prisma/prisma.service';
import { doneResult, recordRun } from '../sync/record-run';
import type { SyncJobsInput, SyncJobsResult } from '../sync/sync.input';
import { fitsWords } from '../sync/word-match';
import type { ArbeitnowPage } from './arbeitnow';
import { fromArbeitnow, readArbeitnowPage } from './arbeitnow';

/** Each page has about 100 jobs, newest first; a run reads at most this many pages. */
const MAX_PAGES = 5;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Imports from Arbeitnow, a Berlin job board with an open API (no key, no cost). The API can't
 * be searched, so a run reads the newest pages and keeps the jobs that fit, like career pages.
 */
@Injectable()
export class ArbeitnowSyncService {
  private readonly logger = new Logger(ArbeitnowSyncService.name);

  constructor(
    private readonly jobs: JobsService,
    private readonly prisma: PrismaService,
  ) {}

  async sync(
    input: SyncJobsInput,
    options: { userId: number; savedSearchId?: number; scheduled?: boolean },
  ): Promise<SyncJobsResult> {
    const startedAt = new Date();
    const oldest = startedAt.getTime() - input.maxAgeDays * DAY_MS;
    const postings: BoardPosting[] = [];
    let pages = 0;
    for (let page = 1; page <= MAX_PAGES; page++) {
      const batch = fromArbeitnow(await this.page(page));
      pages += 1;
      postings.push(...batch);
      const last = batch.at(-1)?.postedAt;
      if (batch.length === 0 || (last && last.getTime() < oldest)) break;
    }
    // The title check is by words, like the Federal Employment Agency's: "Senior Frontend" also
    // fits "Frontend Developer (Senior)", and a skill named in the ad fits too.
    const wanted = postings.filter(
      (posting) =>
        fitsSearch(
          posting,
          {
            titles: [],
            maxAgeDays: input.maxAgeDays,
            remoteOnly: input.remoteOnly,
            ...(input.locations ? { locations: input.locations } : {}),
            ...(input.excludeTitles ? { excludeTitles: input.excludeTitles } : {}),
            ...(input.employmentTypes ? { employmentTypes: input.employmentTypes } : {}),
          },
          startedAt,
        ) && fitsWords(posting, input.titles, input.skills),
    );
    const saved = await this.jobs.upsertMany(
      wanted.map((posting) =>
        mapPosting(
          posting,
          {
            externalId: `an:${posting.id}`,
            source: JobSource.ARBEITNOW,
            provider: 'arbeitnow',
            company: 'Arbeitnow',
          },
          startedAt,
        ),
      ),
      options.userId,
      { maxAgeDays: input.maxAgeDays, now: startedAt, languages: input.languages },
    );
    const result = doneResult(pages, wanted.length, saved);
    await recordRun(this.prisma, ImportSource.ARBEITNOW, input, result, {
      startedAt,
      ...options,
    });
    this.logger.log(
      `Arbeitnow: ${postings.length} jobs read, ${wanted.length} fit (${result.created} new)`,
    );
    return result;
  }

  /** One page of the board, newest first. Also read by the job alert completer. */
  page(page: number): Promise<ArbeitnowPage> {
    return readArbeitnowPage(page);
  }
}
