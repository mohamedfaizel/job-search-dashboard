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
import { adLines, contactsFromAd } from './job-ad-contacts';
import { neverRead, pageBodyText, pageLinks, postingData } from './job-page';
import { quoteFound } from './quote';
import type { RobotsRules } from './robots';
import { robotsAllow } from './robots';
import type { CachedPage } from './site-cache.service';
import { SiteCache } from './site-cache.service';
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
/** How long one search may hold a site: enough for robots.txt, the home page and 6 pages. */
const SITE_LEASE_MS = 3 * 60 * 1000;
/** A search waits for another one on the same site: up to 40 checks, 3 seconds apart (2 min). */
const SITE_WAIT_TRIES = 40;
const SITE_WAIT_STEP_MS = 3000;

/** Another search is still reading this site; the outbox runs this one again a bit later. */
export class SiteBusyError extends Error {
  constructor(host: string) {
    super(`Another search is reading ${host}`);
  }
}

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

/** What reading the full job page gave: where we looked, who was saved, and leads to the website. */
export interface JobPageResult {
  page: SearchedPage;
  contactIds: number[];
  /** The employer's website as the page's JobPosting data states it, or null. */
  website: string | null;
  /** The page's own address and its links, to look for the company's website among them. */
  links: string[];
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
    private readonly cache: SiteCache,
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
    await this.waitForSite(host, run);
    try {
      return await this.searchSite(run, origin, host);
    } finally {
      await this.cache.unlock(host);
    }
  }

  /**
   * Takes the site's lease, so only one search reads a site at a time across all users (M2).
   * Waits a little for another search to finish (its pages are then in the cache); if it is
   * still busy, throws, and the outbox runs this search again later.
   */
  private async waitForSite(host: string, run: SiteRun): Promise<void> {
    for (let tries = 1; ; tries++) {
      const now = new Date();
      if (await this.cache.lock(host, now, new Date(now.getTime() + SITE_LEASE_MS))) return;
      if (tries >= SITE_WAIT_TRIES || !run.stillOwned()) throw new SiteBusyError(host);
      await this.reader.pause(SITE_WAIT_STEP_MS);
    }
  }

  private async searchSite(
    run: SiteRun,
    origin: string,
    host: string,
  ): Promise<{ pages: SearchedPage[]; contactIds: number[] }> {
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
        const result = await this.readPage(
          run,
          host,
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

  /**
   * One page: from the shared 7-day cache when another search read it lately, else read now,
   * at most 1 request per second, and kept in the cache for the next search.
   */
  private async fetchCached(
    host: string,
    url: string,
    beforeRedirect: (next: URL) => Promise<void>,
  ): Promise<CachedPage | 'UNREACHABLE'> {
    const cached = await this.cache.page(url);
    if (cached) return cached;
    await this.reader.pause(PAUSE_MS);
    let page: CachedPage;
    try {
      const read = await this.reader.page(url, beforeRedirect);
      page = { finalUrl: read.url, outcome: 'READ', html: read.html };
    } catch (error) {
      if (!(error instanceof PageError)) throw error;
      if (error.status !== 404 && error.status !== 410) return 'UNREACHABLE';
      page = { finalUrl: url, outcome: 'NOT_FOUND', html: '' };
    }
    await this.cache.savePage(host, url, page);
    return page;
  }

  /**
   * The full job page (the employer's or its job system's page): one page, robots.txt obeyed,
   * through the shared 7-day cache. People named in its contact box are saved as named in the job
   * ad, with this page as the proof. Never a job board or social site (see job-page.ts).
   */
  async readJobPage(run: Omit<SiteRun, 'website'>, url: string): Promise<JobPageResult> {
    const none = (skipped: string): JobPageResult => ({
      page: { source: 'JOB_PAGE', url, found: 0, skipped },
      contactIds: [],
      website: null,
      links: [],
    });
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      return none('UNREACHABLE');
    }
    const host = siteHost(parsed.hostname);
    const robots = await this.robotsOf(host, parsed.origin);
    if (!robots) return none('UNREACHABLE');
    if (!robotsAllow(robots, parsed.pathname)) return none('ROBOTS');
    let read: CachedPage | 'UNREACHABLE';
    try {
      read = await this.fetchCached(host, url, async (next) => {
        if (neverRead(next.toString())) throw new RobotsRedirectError(next.toString());
        await this.redirectGuard(host, robots)(next);
      });
    } catch (error) {
      if (!(error instanceof RobotsRedirectError)) throw error;
      return none('ROBOTS');
    }
    if (read === 'UNREACHABLE') return none('UNREACHABLE');
    if (read.outcome === 'NOT_FOUND') return none('NOT_FOUND');
    const { html, finalUrl } = read;
    const posting = postingData(html);
    // The JobPosting text first (the ad itself), then the page without menus and footer.
    const text = [posting.text, pageBodyText(html)].filter(Boolean).join('\n');
    const source = adLines(text).join('\n');
    const contactIds: number[] = [];
    for (const person of contactsFromAd(text, run.companyName)) {
      const id = await this.store.save(run.userId, run.jobId, run.companyId, {
        ...person,
        roleKind: 'JOB_AD',
        source: 'JOB_AD',
        url: finalUrl,
        quoteMatched: quoteFound(person.quote, source),
        emailState: 'PUBLISHED',
      });
      if (id !== null) contactIds.push(id);
    }
    return {
      page: { source: 'JOB_PAGE', url: finalUrl, found: contactIds.length },
      contactIds,
      website: posting.website,
      links: [finalUrl, ...pageLinks(html, finalUrl)],
    };
  }

  private async readPage(
    run: SiteRun,
    host: string,
    source: ContactSource,
    kind: PageKind,
    url: string,
    beforeRedirect: (next: URL) => Promise<void>,
  ): Promise<{ page: SearchedPage; contactIds: number[] }> {
    let read: CachedPage | 'UNREACHABLE';
    try {
      read = await this.fetchCached(host, url, beforeRedirect);
    } catch (error) {
      // A redirect robots.txt does not allow: nothing was read, and nothing is cached (M3).
      if (!(error instanceof RobotsRedirectError)) throw error;
      return { page: { source, url: error.url, found: 0, skipped: 'ROBOTS' }, contactIds: [] };
    }
    if (read === 'UNREACHABLE') {
      return { page: { source, url, found: 0, skipped: 'UNREACHABLE' }, contactIds: [] };
    }
    if (read.outcome === 'NOT_FOUND') {
      return { page: { source, url, found: 0, skipped: 'NOT_FOUND' }, contactIds: [] };
    }
    const { html, finalUrl } = read;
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
