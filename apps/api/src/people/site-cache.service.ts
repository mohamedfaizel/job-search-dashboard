import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

/** A company page as a search read it: the page, or "nothing there" (404, 410). */
export interface CachedPage {
  finalUrl: string;
  outcome: 'READ' | 'NOT_FOUND';
  html: string;
}

/** Company pages are reused for this long, like robots.txt and the page links. */
export const PAGE_CACHE_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Prisma keeps DateTime as UTC without a zone; raw SQL casts ISO text the same way. */
const iso = (date: Date) => date.toISOString();

/**
 * What People searches share about company websites, for every user (M2): a lease so only one
 * search reads a site at a time, and the pages read in the last 7 days. Both live in the
 * database, so every API process and every restart agrees; nothing is kept in memory. Only
 * public pages are kept here, never who searched or what they did.
 */
@Injectable()
export class SiteCache {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Takes the site's lease until `until`. False when another search holds it now. One SQL
   * statement, so two searches can't both take it. A new site gets a placeholder row that is
   * "not checked yet", so the search still reads its robots.txt first.
   */
  async lock(host: string, now: Date, until: Date): Promise<boolean> {
    const rows = await this.prisma.$queryRaw<{ host: string }[]>`
      INSERT INTO "CompanySite" ("host", "robotsOk", "checkedAt", "lockedUntil")
      VALUES (${host}, false, CAST(${iso(new Date(0))} AS timestamp(3)),
              CAST(${iso(until)} AS timestamp(3)))
      ON CONFLICT ("host") DO UPDATE SET "lockedUntil" = EXCLUDED."lockedUntil"
      WHERE "CompanySite"."lockedUntil" IS NULL
         OR "CompanySite"."lockedUntil" < CAST(${iso(now)} AS timestamp(3))
      RETURNING "host"`;
    return rows.length > 0;
  }

  /** Gives the lease back, so a waiting search can start at once. */
  async unlock(host: string): Promise<void> {
    await this.prisma.companySite.updateMany({ where: { host }, data: { lockedUntil: null } });
  }

  /** The page from the last 7 days, or null when it has to be read. */
  async page(url: string, now = new Date()): Promise<CachedPage | null> {
    const since = new Date(now.getTime() - PAGE_CACHE_DAYS * DAY_MS);
    const row = await this.prisma.companySitePage.findFirst({
      where: { url, readAt: { gte: since } },
      select: { finalUrl: true, outcome: true, html: true },
    });
    if (row?.outcome !== 'READ' && row?.outcome !== 'NOT_FOUND') return null;
    return { finalUrl: row.finalUrl, outcome: row.outcome, html: row.html };
  }

  async savePage(host: string, url: string, page: CachedPage): Promise<void> {
    const data = { host, ...page, readAt: new Date() };
    await this.prisma.companySitePage.upsert({
      where: { url },
      create: { url, ...data },
      update: data,
    });
  }

  /** The daily clean-up: pages older than 7 days are deleted. */
  async deleteOld(now: Date): Promise<number> {
    const { count } = await this.prisma.companySitePage.deleteMany({
      where: { readAt: { lt: new Date(now.getTime() - PAGE_CACHE_DAYS * DAY_MS) } },
    });
    return count;
  }
}
