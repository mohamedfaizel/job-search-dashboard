import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ApiKeysService } from '../api-keys/api-keys.service';
import { apiError } from '../common/api-error';
import { fitsSearch, mapPosting } from '../company-boards/company-boards.mapper';
import type { BoardPosting } from '../company-boards/company-boards.types';
import { ImportSource, JobSource } from '../generated/prisma/enums';
import { JobsService } from '../jobs/jobs.service';
import { PrismaService } from '../prisma/prisma.service';
import { adzunaCode } from '../sync/coverage';
import { doneResult, recordRun } from '../sync/record-run';
import type { SyncJobsInput, SyncJobsResult } from '../sync/sync.input';
import { ADZUNA_COUNTRIES, fromAdzuna } from './adzuna';
import { AdzunaClient } from './adzuna.client';

/** A run makes at most this many calls: one per job title and place. */
export const ADZUNA_MAX_CALLS = 10;

/** Adzuna searches one country; Germany unless the search names another it has. */
export function adzunaCountry(input: SyncJobsInput): string {
  // The first of your countries that Adzuna has; never Germany in place of a country it lacks
  // (the search leaves Adzuna out then, see sync/coverage.ts).
  const codes = (input.countryCodes ?? []).map(adzunaCode);
  return codes.find((code) => (ADZUNA_COUNTRIES as readonly string[]).includes(code)) ?? 'de';
}

interface AdzunaCall {
  title: string;
  where: string | null;
}

/** The calls a search makes: each title in each place (or anywhere), at most {@link ADZUNA_MAX_CALLS}. */
export function adzunaCalls(input: SyncJobsInput): AdzunaCall[] {
  const clean = (list: string[] | undefined) => (list ?? []).map((s) => s.trim()).filter(Boolean);
  const places: (string | null)[] = clean(input.locations);
  if (places.length === 0) places.push(null);
  return clean(input.titles)
    .flatMap((title) => places.map((where): AdzunaCall => ({ title, where })))
    .slice(0, ADZUNA_MAX_CALLS);
}

/** Adzuna can ask for one job type only. */
function onlyFlag(types: string[] | undefined): string | null {
  const flags: Record<string, string> = {
    'full-time': 'full_time',
    'part-time': 'part_time',
    contract: 'contract',
  };
  return types?.length === 1 ? (flags[types[0] ?? ''] ?? null) : null;
}

/**
 * Imports from Adzuna with the user's own App ID and key: one call per job title (and place),
 * up to 50 newest ads each. Adzuna's terms ask that each ad shows "Jobs by Adzuna", which the
 * jobs table does.
 */
@Injectable()
export class AdzunaSyncService {
  private readonly logger = new Logger(AdzunaSyncService.name);

  constructor(
    private readonly client: AdzunaClient,
    private readonly keys: ApiKeysService,
    private readonly jobs: JobsService,
    private readonly prisma: PrismaService,
  ) {}

  async sync(
    input: SyncJobsInput,
    options: { userId: number; savedSearchId?: number; scheduled?: boolean },
  ): Promise<SyncJobsResult> {
    const secret = await this.keys.secret(options.userId, 'ADZUNA');
    if (!secret) {
      throw apiError(
        BadRequestException,
        'ADZUNA_KEY_MISSING',
        'Add your Adzuna App ID and key in Settings > API keys first.',
      );
    }
    const startedAt = new Date();
    const country = adzunaCountry(input);
    const calls = adzunaCalls(input);
    const found = new Map<string, BoardPosting>();
    for (const call of calls) {
      const page = await this.client.search(
        {
          country,
          title: call.title,
          where: call.where,
          maxDaysOld: input.maxAgeDays,
          only: onlyFlag(input.employmentTypes),
        },
        secret,
      );
      for (const posting of fromAdzuna(page)) found.set(posting.id, posting);
    }
    // Adzuna already searched by title and place; the other filters are ours.
    const wanted = [...found.values()].filter((posting) =>
      fitsSearch(
        posting,
        {
          titles: [],
          maxAgeDays: input.maxAgeDays,
          remoteOnly: input.remoteOnly,
          excludeTitles: input.excludeTitles ?? [],
          employmentTypes: input.employmentTypes ?? [],
        },
        startedAt,
      ),
    );
    const saved = await this.jobs.upsertMany(
      wanted.map((posting) =>
        mapPosting(
          posting,
          {
            externalId: `az:${country}:${posting.id}`,
            source: JobSource.ADZUNA,
            provider: 'adzuna',
            company: 'Adzuna',
          },
          startedAt,
        ),
      ),
      options.userId,
      { maxAgeDays: input.maxAgeDays, now: startedAt, languages: input.languages },
    );
    const result = doneResult(calls.length, wanted.length, saved);
    await recordRun(this.prisma, ImportSource.ADZUNA, input, result, { startedAt, ...options });
    this.logger.log(
      `Adzuna: ${calls.length} call(s), ${wanted.length} jobs (${result.created} new)`,
    );
    return result;
  }
}
