import { Injectable, Logger } from '@nestjs/common';
import { fromAdzuna } from '../adzuna/adzuna';
import { AdzunaClient } from '../adzuna/adzuna.client';
import { ApiKeysService } from '../api-keys/api-keys.service';
import { fromArbeitnow } from '../arbeitnow/arbeitnow';
import { ArbeitnowSyncService } from '../arbeitnow/arbeitnow-sync.service';
import { ArbeitsagenturClient } from '../arbeitsagentur/arbeitsagentur.client';
import { isUsable, mapArbeitsagenturJob } from '../arbeitsagentur/arbeitsagentur.mapper';
import { parseBoard } from '../company-boards/board-ref';
import { CompanyBoardsClient } from '../company-boards/company-boards.client';
import { mapBoardPosting, mapPosting } from '../company-boards/company-boards.mapper';
import type { BoardPosting, BoardRef } from '../company-boards/company-boards.types';
import { ATS_NAMES } from '../company-boards/company-boards.types';
import { JobSource } from '../generated/prisma/enums';
import type { MappedJob } from '../jobhunter/jobhunter.mapper';
import { PrismaService } from '../prisma/prisma.service';
import { companyMatches, placeMatches, slugGuesses, titleMatches } from './alert-match';

/** What the email told us about a job: enough to look for its full ad. */
export interface AlertLookup {
  title: string;
  truncated: boolean;
  company: string;
  city: string | null;
}

/** The full ad, found in a free source, as we store it. */
export interface FoundAd {
  mapped: MappedJob;
  /** The source's name for the table, e.g. "greenhouse" or "arbeitsagentur". */
  board: string;
}

/** A company's career page is looked for again after this long. */
const BOARD_RECHECK_MS = 30 * 24 * 60 * 60 * 1000;
/** New companies whose career page one run looks for (each guess is a few requests). */
const MAX_BOARD_SEARCHES = 5;
/** Arbeitnow pages read once per run, shared by every job in it. */
const ARBEITNOW_PAGES = 3;

/** What one run has read already, so ten jobs from one company read its page once. */
export class CompleteRun {
  boards = new Map<string, Promise<BoardPosting[]>>();
  arbeitnow: Promise<BoardPosting[]> | null = null;
  boardSearches = 0;
}

/**
 * Finds the full ad of a job from an alert email, in the free sources only: the company's own
 * career page, then the Arbeitsagentur, Arbeitnow, and Adzuna with the user's own key. It
 * stops at the first one that has it. It never opens the board page the email links to.
 */
@Injectable()
export class AlertCompleteService {
  private readonly logger = new Logger(AlertCompleteService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly boards: CompanyBoardsClient,
    private readonly arbeitsagentur: ArbeitsagenturClient,
    private readonly arbeitnow: ArbeitnowSyncService,
    private readonly adzuna: AdzunaClient,
    private readonly keys: ApiKeysService,
  ) {}

  async find(userId: number, job: AlertLookup, run: CompleteRun): Promise<FoundAd | null> {
    const steps: [string, () => Promise<FoundAd | null>][] = [
      ['career page', () => this.fromCareerPage(job, run)],
      ['Arbeitsagentur', () => this.fromArbeitsagentur(job)],
      ['Arbeitnow', () => this.fromArbeitnow(job, run)],
      ['Adzuna', () => this.fromAdzuna(userId, job)],
    ];
    for (const [name, step] of steps) {
      try {
        const found = await step();
        if (found) return found;
      } catch (error) {
        // One source down is no reason to stop: the next one may have the job.
        this.logger.warn(`Alert job lookup in ${name} failed: ${String(error)}`);
      }
    }
    return null;
  }

  private matches(job: AlertLookup, posting: BoardPosting): boolean {
    return (
      titleMatches(job.title, job.truncated, posting.title) &&
      (posting.company === null || companyMatches(job.company, posting.company)) &&
      (posting.remote === true || placeMatches(job.city, posting.location))
    );
  }

  private async fromCareerPage(job: AlertLookup, run: CompleteRun): Promise<FoundAd | null> {
    const board = await this.careerPage(job.company, run);
    if (!board) return null;
    const key = `${board.ats}:${board.slug}`;
    if (!run.boards.has(key)) run.boards.set(key, this.boards.postings(board));
    const postings = (await run.boards.get(key)) ?? [];
    const hit = postings.find((posting) =>
      this.matches(job, { ...posting, company: posting.company ?? job.company }),
    );
    if (!hit) return null;
    const [full = hit] = await this.boards.withText(board, [hit]);
    const mapped = mapBoardPosting(board, full);
    // The board's slug makes a poor name ("deliveryhero"): the email's name is the real one.
    mapped.company.name = job.company;
    return { mapped, board: board.ats };
  }

  /**
   * The company's career page: the one found before, else a guess from its name on each tool
   * we can read. The answer (also "none") is kept on the company for a month.
   */
  private async careerPage(company: string, run: CompleteRun): Promise<BoardRef | null> {
    const row = await this.prisma.company.findUnique({
      where: { name: company },
      select: { id: true, board: true, boardCheckedAt: true },
    });
    const fresh =
      row?.boardCheckedAt && Date.now() - row.boardCheckedAt.getTime() < BOARD_RECHECK_MS;
    if (row && fresh) return row.board ? parseBoard(row.board) : null;
    if (!row || run.boardSearches >= MAX_BOARD_SEARCHES) return null;
    run.boardSearches += 1;
    let found: BoardRef | null = null;
    for (const slug of slugGuesses(company)) {
      for (const ats of ATS_NAMES) {
        const ref = { ats, slug };
        const postings = await this.boards.postings(ref).catch(() => null);
        if (postings && postings.length > 0) {
          run.boards.set(`${ats}:${slug}`, Promise.resolve(postings));
          found = ref;
          break;
        }
      }
      if (found) break;
    }
    await this.prisma.company.update({
      where: { id: row.id },
      data: { board: found ? `${found.ats}:${found.slug}` : '', boardCheckedAt: new Date() },
    });
    return found;
  }

  private async fromArbeitsagentur(job: AlertLookup): Promise<FoundAd | null> {
    const reply = await this.arbeitsagentur.search({
      what: job.title,
      where: job.city ?? undefined,
      days: 60,
      page: 1,
      size: 25,
    });
    const hit = (reply.stellenangebote ?? [])
      .filter(isUsable)
      .find(
        (listing) =>
          titleMatches(job.title, job.truncated, listing.titel) &&
          companyMatches(job.company, listing.arbeitgeber),
      );
    if (!hit) return null;
    const detail = await this.arbeitsagentur.detail(hit.refnr).catch(() => null);
    return { mapped: mapArbeitsagenturJob(hit, detail), board: 'arbeitsagentur' };
  }

  private async fromArbeitnow(job: AlertLookup, run: CompleteRun): Promise<FoundAd | null> {
    run.arbeitnow ??= this.arbeitnowPages();
    const hit = (await run.arbeitnow).find((posting) => this.matches(job, posting));
    if (!hit) return null;
    return {
      mapped: mapPosting(hit, {
        externalId: `an:${hit.id}`,
        source: JobSource.ARBEITNOW,
        provider: 'arbeitnow',
        company: job.company,
      }),
      board: 'arbeitnow',
    };
  }

  private async arbeitnowPages(): Promise<BoardPosting[]> {
    const all: BoardPosting[] = [];
    for (let page = 1; page <= ARBEITNOW_PAGES; page++) {
      const batch = fromArbeitnow(await this.arbeitnow.page(page));
      all.push(...batch);
      if (batch.length === 0) break;
    }
    return all;
  }

  /** Only with the user's own Adzuna key: one call, which counts toward their Adzuna plan. */
  private async fromAdzuna(userId: number, job: AlertLookup): Promise<FoundAd | null> {
    const secret = await this.keys.secret(userId, 'ADZUNA');
    if (!secret) return null;
    const page = await this.adzuna.search(
      { country: 'de', title: job.title, where: job.city, maxDaysOld: 60, perPage: 20 },
      secret,
    );
    const hit = fromAdzuna(page).find((posting) => this.matches(job, posting));
    if (!hit) return null;
    return {
      mapped: mapPosting(hit, {
        externalId: `az:de:${hit.id}`,
        source: JobSource.ADZUNA,
        provider: 'adzuna',
        company: job.company,
      }),
      board: 'adzuna',
    };
  }
}
