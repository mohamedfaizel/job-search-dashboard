import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { apiError } from '../common/api-error';
import { ImportSource, JobSource } from '../generated/prisma/enums';
import { ALERT_SENDERS } from '../gmail/alert-mail';
import { PrismaService } from '../prisma/prisma.service';
import type { AlertSetupModel, WatchSuggestionModel } from './alert-jobs.model';
import type { AlertRaw } from './alert-jobs.service';
import { alertSearchUrl, SETUP_BOARDS } from './alert-links';
import { subjectMatches } from './alert-match';

/** A company comes up as "Watch its career page?" after this many alert jobs. */
export const WATCH_AFTER = 3;

interface AlertRow {
  provider: string | null;
  companyId: number;
  raw: AlertRaw | null;
}

/**
 * Setting up and learning from job alerts: one button per board for each saved search (filled
 * in from the search), and the companies whose career pages you could watch instead.
 */
@Injectable()
export class AlertSetupService {
  constructor(private readonly prisma: PrismaService) {}

  /** The alert jobs on your list, with the email each came from. */
  private async alertRows(userId: number, companyId?: number): Promise<AlertRow[]> {
    const rows = await this.prisma.job.findMany({
      where: {
        source: JobSource.EMAIL_ALERT,
        listedFor: { some: { userId } },
        ...(companyId === undefined ? {} : { companyId }),
      },
      select: { provider: true, companyId: true, raw: true },
      orderBy: { createdAt: 'desc' },
      take: 2000,
    });
    return rows.map((row) => ({ ...row, raw: row.raw as unknown as AlertRaw | null }));
  }

  /** Saved search › "Get this search by email too": each board, and what its alert brought. */
  async setup(userId: number, searchId: number): Promise<AlertSetupModel[]> {
    const search = await this.prisma.savedSearch.findFirst({
      where: { id: searchId, userId },
      select: { titles: true, locations: true },
    });
    if (!search) {
      throw apiError(
        NotFoundException,
        'SAVED_SEARCH_NOT_FOUND',
        `Saved search ${String(searchId)} not found`,
        { id: searchId },
      );
    }
    const mine = (await this.alertRows(userId)).filter((row) =>
      subjectMatches(row.raw?.alert.subject, search.titles),
    );
    return SETUP_BOARDS.map((board) => {
      const rows = mine.filter((row) => row.provider === board);
      return {
        board,
        name: ALERT_SENDERS.find((sender) => sender.board === board)?.name ?? board,
        emails: new Set(rows.map((row) => row.raw?.alert.mailId)).size,
        jobs: rows.length,
        url: alertSearchUrl(board, search.titles[0] ?? '', search.locations[0] ?? ''),
      };
    });
  }

  /**
   * Companies that came up in your alerts at least 3 times and whose career page we can read,
   * not watched by a saved search yet and not turned down. Most alert jobs first.
   */
  async suggestions(userId: number): Promise<WatchSuggestionModel[]> {
    const boards = ALERT_SENDERS.map((sender) => sender.board);
    const [counts, profile, searches] = await Promise.all([
      this.prisma.job.groupBy({
        by: ['companyId'],
        where: {
          listedFor: { some: { userId } },
          // Alert jobs, and the career page jobs an alert led to (the board is in "also on").
          OR: [{ source: JobSource.EMAIL_ALERT }, { alsoOn: { hasSome: boards } }],
        },
        _count: { _all: true },
      }),
      this.prisma.profile.findUnique({
        where: { userId },
        select: { watchSuggestionsOff: true },
      }),
      this.prisma.savedSearch.findMany({ where: { userId }, select: { boards: true } }),
    ]);
    const often = counts.filter((row) => row._count._all >= WATCH_AFTER);
    if (often.length === 0) return [];
    const skip = new Set([
      ...searches.flatMap((search) => search.boards.map((board) => board.toLowerCase())),
      ...(profile?.watchSuggestionsOff ?? []),
    ]);
    const companies = await this.prisma.company.findMany({
      where: { id: { in: often.map((row) => row.companyId) }, board: { not: null } },
      select: { id: true, name: true, board: true },
    });
    const jobsOf = new Map(often.map((row) => [row.companyId, row._count._all]));
    return companies
      .flatMap((company) =>
        company.board && !skip.has(company.board)
          ? [
              {
                companyId: company.id,
                company: company.name,
                board: company.board,
                jobs: jobsOf.get(company.id) ?? 0,
              },
            ]
          : [],
      )
      .sort((a, b) => b.jobs - a.jobs || a.company.localeCompare(b.company));
  }

  /**
   * Adds the company's career page to a saved search's Company career pages: the search its
   * alerts belong to, or your first one. Returns that search's name.
   */
  async watch(userId: number, companyId: number): Promise<string> {
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { board: true },
    });
    if (!company?.board) {
      throw apiError(NotFoundException, 'NO_CAREER_PAGE', 'No career page for this company', {
        id: companyId,
      });
    }
    const searches = await this.prisma.savedSearch.findMany({
      where: { userId },
      select: {
        id: true,
        name: true,
        titles: true,
        source: true,
        extraSources: true,
        boards: true,
      },
      orderBy: { id: 'asc' },
    });
    const subjects = (await this.alertRows(userId, companyId)).map((row) => row.raw?.alert.subject);
    let pick = searches[0];
    let best = 0;
    for (const search of searches) {
      const hits = subjects.filter((subject) => subjectMatches(subject, search.titles)).length;
      if (hits > best) {
        best = hits;
        pick = search;
      }
    }
    if (!pick) {
      throw apiError(BadRequestException, 'NO_SAVED_SEARCH', 'Save a search first');
    }
    const board = company.board;
    const reads =
      pick.source === ImportSource.COMPANY_BOARDS ||
      pick.extraSources.includes(ImportSource.COMPANY_BOARDS);
    await this.prisma.savedSearch.update({
      where: { id: pick.id },
      data: {
        ...(pick.boards.includes(board) ? {} : { boards: { push: board } }),
        ...(reads ? {} : { extraSources: { push: ImportSource.COMPANY_BOARDS } }),
      },
    });
    return pick.name;
  }

  /** "No thanks": the company's career page isn't suggested again. */
  async dismiss(userId: number, companyId: number): Promise<boolean> {
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { board: true },
    });
    if (!company?.board) return false;
    const profile = await this.prisma.profile.findUnique({
      where: { userId },
      select: { watchSuggestionsOff: true },
    });
    if (profile?.watchSuggestionsOff.includes(company.board)) return true;
    await this.prisma.profile.upsert({
      where: { userId },
      create: { userId, watchSuggestionsOff: [company.board] },
      update: { watchSuggestionsOff: { push: company.board } },
      select: { userId: true },
    });
    return true;
  }
}
