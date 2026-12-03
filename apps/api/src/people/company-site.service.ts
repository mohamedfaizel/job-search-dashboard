import { Injectable } from '@nestjs/common';
import type { ContactSource, Prisma } from '../generated/prisma/client';
import { PageError } from '../job-page/safe-fetch';
import { PrismaService } from '../prisma/prisma.service';
import type { PageContact, PageKind } from './company-pages';
import {
  findPageLinks,
  peopleFromCareerPage,
  peopleFromImpressum,
  peopleFromTeamPage,
  siteOrigin,
} from './company-pages';
import { ContactStore } from './contact-store.service';
import { adLines } from './job-ad-contacts';
import { quoteFound } from './quote';
import type { RobotsRules } from './robots';
import { robotsAllow } from './robots';
import { SiteReader } from './site-reader.service';

/** One place a search looked, for the "where we looked" list on the People tab. */
export interface SearchedPage {
  source: string;
  url: string;
  found: number;
  /** Why it was not read: ROBOTS (robots.txt says no), UNREACHABLE, NOT_FOUND, NO_WEBSITE. */
  skipped?: string;
}

/** At most this many pages of one company per search, the home page included. */
export const MAX_PAGES = 6;
/** At most 1 request per second to one site. */
export const PAUSE_MS = 1000;
/** Robots.txt and the page links are read again after this long. */
const SITE_CACHE_DAYS = 7;
const SITE_CACHE_MS = SITE_CACHE_DAYS * 24 * 60 * 60 * 1000;
/** How long "robots.txt could not be read" is remembered. */
export const ROBOTS_FAILURE_CACHE_MS = 60 * 60 * 1000;

const KINDS: { kind: PageKind; source: ContactSource }[] = [
  { kind: 'IMPRESSUM', source: 'IMPRESSUM' },
  { kind: 'TEAM', source: 'TEAM_PAGE' },
  { kind: 'CAREER', source: 'CAREER_PAGE' },
];

const READERS: Record<PageKind, (html: string, company: string) => PageContact[]> = {
  IMPRESSUM: peopleFromImpressum,
  TEAM: peopleFromTeamPage,
  CAREER: peopleFromCareerPage,
};

interface Site {
  robotsOk: boolean;
  robots: RobotsRules;
  pages: Partial<Record<PageKind, string[]>>;
}

/**
 * A redirect to a page that robots.txt does not allow us to read (on the same site, or on the
 * other site it points to). Thrown before anything is read from there.
 */
export class RobotsRedirectError extends Error {
  constructor(readonly url: string) {
    super('robots.txt does not allow this redirect');
  }
}

/** "www.acme.de" and "acme.de" are one site. */
function siteHost(hostname: string): string {
  return hostname.toLowerCase().replace(/^www\./, '');
}

export interface SiteRun {
  userId: number;
  jobId: string;
  companyId: number;
  companyName: string;
  website: string;
  /** False once another process took the job over: stop early. */
  stillOwned: () => boolean;
}

/**
 * Reads a company's own pages (Impressum, team, career) for one search, politely: robots.txt
 * first and obeyed, at most 6 pages, at most 1 request per second, through safe-fetch. What is
 * learned about the site (never people) is shared in CompanySite; people are saved per user.
 */
@Injectable()
export class CompanySiteService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reader: SiteReader,
    private readonly store: ContactStore,
  ) {}

  /** Returns where it looked, and the ids of the contacts it saved. */
  async search(run: SiteRun): Promise<{ pages: SearchedPage[]; contactIds: number[] }> {
    const origin = siteOrigin(run.website);
    if (!origin)
      return {
        pages: [{ source: 'WEBSITE', url: '', found: 0, skipped: 'NO_WEBSITE' }],
        contactIds: [],
      };
    const host = siteHost(new URL(origin).hostname);
    const pages: SearchedPage[] = [];
    const contactIds: number[] = [];

    const { site, fetched } = await this.site(host, origin, pages);
    if (!site.robotsOk) {
      pages.push({
        source: 'ROBOTS',
        url: `${origin}/robots.txt`,
        found: 0,
        skipped: 'UNREACHABLE',
      });
      return { pages, contactIds };
    }
    let budget = MAX_PAGES - fetched;
    for (const { kind, source } of KINDS) {
      for (const url of site.pages[kind] ?? []) {
        if (budget <= 0 || !run.stillOwned()) return { pages, contactIds };
        if (!robotsAllow(site.robots, new URL(url).pathname)) {
          pages.push({ source, url, found: 0, skipped: 'ROBOTS' });
          continue;
        }
        budget--;
        await this.reader.pause(PAUSE_MS);
        const result = await this.readPage(
          run,
          source,
          kind,
          url,
          this.redirectGuard(host, site.robots),
        );
        pages.push(result.page);
        contactIds.push(...result.contactIds);
      }
    }
    return { pages, contactIds };
  }

  /** What we know about the site: from the cache, or by reading robots.txt and the home page. */
  private async site(
    host: string,
    origin: string,
    pages: SearchedPage[],
  ): Promise<{ site: Site; fetched: number }> {
    const cached = await this.prisma.companySite.findUnique({ where: { host } });
    // A failed robots.txt read is kept for one hour only, so a site that was down is tried
    // again soon instead of being skipped for a week (L4).
    const maxAge = cached?.robotsOk === false ? ROBOTS_FAILURE_CACHE_MS : SITE_CACHE_MS;
    if (cached && cached.checkedAt.getTime() >= Date.now() - maxAge) {
      return { site: cached as unknown as Site, fetched: 0 };
    }
    const robots = await this.reader.robots(origin);
    let site: Site;
    let fetched = 0;
    if (!robots) {
      site = { robotsOk: false, robots: { allow: [], disallow: ['/'] }, pages: {} };
    } else {
      let links = findPageLinks('', `${origin}/`);
      if (robotsAllow(robots, '/')) {
        fetched = 1;
        try {
          const home = await this.reader.page(`${origin}/`, this.redirectGuard(host, robots));
          links = findPageLinks(home.html, home.url);
          pages.push({ source: 'HOME', url: home.url, found: 0 });
        } catch (error) {
          if (error instanceof RobotsRedirectError) {
            pages.push({ source: 'HOME', url: error.url, found: 0, skipped: 'ROBOTS' });
          } else {
            if (!(error instanceof PageError)) throw error;
            pages.push({ source: 'HOME', url: `${origin}/`, found: 0, skipped: 'UNREACHABLE' });
          }
        }
      } else {
        pages.push({ source: 'HOME', url: `${origin}/`, found: 0, skipped: 'ROBOTS' });
      }
      site = { robotsOk: true, robots, pages: Object.fromEntries(links) };
    }
    const data = {
      robotsOk: site.robotsOk,
      robots: site.robots as unknown as Prisma.InputJsonValue,
      pages: site.pages as unknown as Prisma.InputJsonValue,
      checkedAt: new Date(),
    };
    await this.prisma.companySite.upsert({
      where: { host },
      create: { host, ...data },
      update: data,
    });
    return { site, fetched };
  }

  /**
   * Checked before each redirect is followed: the new address must be allowed by robots.txt.
   * On this site its rules are known; another site's robots.txt is read first (M3). Nothing is
   * read from a page robots.txt does not allow.
   */
  private redirectGuard(host: string, robots: RobotsRules): (next: URL) => Promise<void> {
    return async (next) => {
      const nextHost = siteHost(next.hostname);
      const rules = nextHost === host ? robots : await this.robotsOf(nextHost, next.origin);
      if (!rules || !robotsAllow(rules, next.pathname)) {
        throw new RobotsRedirectError(next.toString());
      }
    };
  }

  /**
   * Another site's robots.txt rules: from the shared cache when it is fresh, else read now. Not
   * written to the cache, because that entry would have no page links.
   */
  private async robotsOf(host: string, origin: string): Promise<RobotsRules | null> {
    const since = new Date(Date.now() - SITE_CACHE_DAYS * 24 * 60 * 60 * 1000);
    const cached = await this.prisma.companySite.findUnique({ where: { host } });
    if (cached?.robotsOk && cached.checkedAt >= since)
      return cached.robots as unknown as RobotsRules;
    return this.reader.robots(origin);
  }

  private async readPage(
    run: SiteRun,
    source: ContactSource,
    kind: PageKind,
    url: string,
    beforeRedirect: (next: URL) => Promise<void>,
  ): Promise<{ page: SearchedPage; contactIds: number[] }> {
    let html: string;
    let finalUrl = url;
    try {
      const page = await this.reader.page(url, beforeRedirect);
      html = page.html;
      finalUrl = page.url;
    } catch (error) {
      if (error instanceof RobotsRedirectError) {
        return { page: { source, url: error.url, found: 0, skipped: 'ROBOTS' }, contactIds: [] };
      }
      if (!(error instanceof PageError)) throw error;
      const skipped = error.status === 404 || error.status === 410 ? 'NOT_FOUND' : 'UNREACHABLE';
      return { page: { source, url, found: 0, skipped }, contactIds: [] };
    }
    const text = adLines(html).join('\n');
    const contactIds: number[] = [];
    for (const person of READERS[kind](html, run.companyName)) {
      const id = await this.store.save(run.userId, run.jobId, run.companyId, {
        ...person,
        source,
        url: finalUrl,
        quoteMatched: quoteFound(person.quote, text),
        emailState: 'PUBLISHED',
      });
      if (id !== null) contactIds.push(id);
    }
    return { page: { source, url: finalUrl, found: contactIds.length }, contactIds };
  }
}
