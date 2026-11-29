import { Injectable } from '@nestjs/common';
import { fromAshby, fromGreenhouse, fromLever } from './board-feeds';
import type {
  AshbyFeed,
  BoardPosting,
  BoardRef,
  GreenhouseFeed,
  LeverPosting,
  RecruiteeFeed,
  SmartRecruitersDetail,
  SmartRecruitersList,
  SmartRecruitersPosting,
} from './company-boards.types';
import {
  fromPersonio,
  fromRecruitee,
  fromSmartRecruiters,
  withSmartRecruitersText,
} from './more-feeds';

/** SmartRecruiters sends 100 postings a page; big companies (Bosch) have thousands. */
const SR_PAGE = 100;
const SR_MAX_PAGES = 10;
/** Its text takes one request per posting, so a run reads it for this many at most a board. */
const SR_MAX_TEXTS = 50;

/**
 * Greenhouse and Lever keep European companies on their own servers: a board that is not on the
 * main one (404) is looked up there too.
 */
const EU_HOSTS: Record<string, string> = {
  'boards-api.greenhouse.io': 'boards-api.eu.greenhouse.io',
  'api.lever.co': 'api.eu.lever.co',
};

/** Reads a company's public career-page feed. Free: no account, no key. */
@Injectable()
export class CompanyBoardsClient {
  private async getJson<T>(url: string): Promise<T> {
    return (await (await this.get(url, 'application/json')).json()) as T;
  }

  private async get(url: string, accept: string): Promise<Response> {
    const res = await fetch(url, {
      headers: { Accept: accept },
      // Big companies (Palantir) send thousands of postings in one answer.
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) {
      // Don't echo the body: the status line is enough to debug.
      const notFound = new Error(`${res.status} ${res.statusText}`.trim());
      const eu = res.status === 404 ? EU_HOSTS[new URL(url).hostname] : undefined;
      if (!eu) throw notFound;
      const next = new URL(url);
      next.hostname = eu;
      // The EU server failing to answer at all says no more than the 404 we already have.
      return this.get(next.toString(), accept).catch((error: unknown) => {
        throw error instanceof TypeError ? notFound : error;
      });
    }
    return res;
  }

  private async smartRecruiters(name: string): Promise<SmartRecruitersPosting[]> {
    const all: SmartRecruitersPosting[] = [];
    for (let page = 0; page < SR_MAX_PAGES; page++) {
      const list = await this.getJson<SmartRecruitersList>(
        `https://api.smartrecruiters.com/v1/companies/${name}/postings?limit=${SR_PAGE}&offset=${page * SR_PAGE}`,
      );
      const content = list.content ?? [];
      all.push(...content);
      if (content.length < SR_PAGE || all.length >= (list.totalFound ?? 0)) break;
    }
    return all;
  }

  /**
   * Adds the text to postings whose list had none (SmartRecruiters), one request each, so only
   * for the postings that fit the search. A posting whose page fails keeps going without text.
   */
  async withText({ ats, slug }: BoardRef, postings: BoardPosting[]): Promise<BoardPosting[]> {
    if (ats !== 'smartrecruiters') return postings;
    const name = encodeURIComponent(slug);
    const out: BoardPosting[] = [];
    for (const [index, posting] of postings.entries()) {
      if (index >= SR_MAX_TEXTS) {
        out.push(posting);
        continue;
      }
      try {
        const detail = await this.getJson<SmartRecruitersDetail>(
          `https://api.smartrecruiters.com/v1/companies/${name}/postings/${encodeURIComponent(posting.id)}`,
        );
        out.push(withSmartRecruitersText(posting, detail));
      } catch {
        out.push(posting);
      }
    }
    return out;
  }

  async postings({ ats, slug }: BoardRef): Promise<BoardPosting[]> {
    const name = encodeURIComponent(slug);
    switch (ats) {
      case 'greenhouse':
        return fromGreenhouse(
          await this.getJson<GreenhouseFeed>(
            `https://boards-api.greenhouse.io/v1/boards/${name}/jobs?content=true`,
          ),
        );
      case 'lever': {
        const feed = await this.getJson<LeverPosting[]>(
          `https://api.lever.co/v0/postings/${name}?mode=json`,
        );
        return fromLever(Array.isArray(feed) ? feed : []);
      }
      case 'ashby':
        return fromAshby(
          await this.getJson<AshbyFeed>(`https://api.ashbyhq.com/posting-api/job-board/${name}`),
        );
      case 'personio': {
        const res = await this.get(`https://${name}.jobs.personio.de/xml`, 'application/xml');
        const xml = await res.text();
        // An unknown company gets Personio's web page, not a feed.
        if (!xml.includes('<workzag-jobs')) throw new Error('404 Not Found');
        return fromPersonio(xml, slug);
      }
      case 'smartrecruiters':
        return fromSmartRecruiters(await this.smartRecruiters(name), slug);
      case 'recruitee':
        return fromRecruitee(
          await this.getJson<RecruiteeFeed>(`https://${name}.recruitee.com/api/offers/`),
        );
    }
  }
}
