import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { apiError } from '../common/api-error';
import { fitsSearch, mapPosting } from '../company-boards/company-boards.mapper';
import type { BoardPosting } from '../company-boards/company-boards.types';
import { ImportSource, JobSource } from '../generated/prisma/enums';
import { JobsService } from '../jobs/jobs.service';
import { PrismaService } from '../prisma/prisma.service';
import { doneResult, recordRun } from '../sync/record-run';
import type { SyncJobsInput, SyncJobsResult } from '../sync/sync.input';
import type { ArbeitnowPage } from './arbeitnow';
import { fromArbeitnow } from './arbeitnow';

const API = 'https://www.arbeitnow.com/api/job-board-api';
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
    const wanted = postings.filter((posting) => fitsSearch(posting, input, startedAt));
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
  async page(page: number): Promise<ArbeitnowPage> {
    const res = await fetch(`${API}?page=${page}`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(30_000),
    }).catch(() => null);
    if (!res?.ok) {
      throw apiError(
        ServiceUnavailableException,
        'SOURCE_DOWN',
        `Arbeitnow isn't answering right now${res ? ` (${res.status})` : ''}. Try again in a few minutes.`,
        { source: 'Arbeitnow' },
      );
    }
    return (await res.json()) as ArbeitnowPage;
  }
}
