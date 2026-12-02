import { promises as dns } from 'node:dns';
import { Injectable } from '@nestjs/common';
import { fetchPage, PageError } from '../job-page/safe-fetch';
import type { RobotsRules } from './robots';
import { ALLOW_ALL, parseRobots, ROBOTS_AGENT } from './robots';

const MX_TIMEOUT_MS = 5000;

/** An HTML document starts like this; a robots.txt never does. */
const HTML_START = /^\s*(?:<!doctype\s+html|<html[\s>]|<head[\s>]|<body[\s>]|<!--)/i;

/**
 * The rules in a robots.txt body. Null when the body is an HTML page, which is not a robots file
 * (and must not count as an empty one that allows everything).
 */
export function robotsFromBody(body: string): RobotsRules | null {
  const text = body.replace(/^\uFEFF/, '');
  if (HTML_START.test(text)) return null;
  return parseRobots(text);
}

/**
 * Everything People Intelligence reads from the internet goes through here: company pages and
 * robots.txt (through safe-fetch, so private networks stay blocked) and the mail-server (MX)
 * lookup. Tests replace these methods instead of opening the web.
 */
@Injectable()
export class SiteReader {
  /** Says who we are, so a site's robots.txt rules for us apply and its owner can find us. */
  readonly userAgent = `Mozilla/5.0 (compatible; ${ROBOTS_AGENT}/1.0; people search for one job seeker)`;

  /**
   * One HTML page of a company site. Throws PageError when it can't be read. `beforeRedirect`
   * runs before a redirect is followed, so the new address's robots.txt can be checked first.
   */
  async page(
    url: string,
    beforeRedirect?: (next: URL) => Promise<void>,
  ): Promise<{ html: string; url: string }> {
    return fetchPage(url, undefined, {
      userAgent: this.userAgent,
      ...(beforeRedirect ? { beforeRedirect } : {}),
    });
  }

  /**
   * The site's robots.txt rules for us. No robots.txt (404, 410) means nothing is blocked. The
   * rules are read whatever content type the server sends (text/html, octet-stream ...). Null
   * when it could not be read: a timeout, a server error, or an HTML page (often an error page
   * answered with 200) instead of a robots file. Then we read nothing on that site.
   */
  async robots(origin: string): Promise<RobotsRules | null> {
    try {
      const { html } = await fetchPage(`${origin}/robots.txt`, undefined, {
        text: true,
        userAgent: this.userAgent,
      });
      return robotsFromBody(html);
    } catch (error) {
      if (!(error instanceof PageError)) throw error;
      if (error.status !== undefined && error.status >= 400 && error.status < 500) return ALLOW_ALL;
      return null;
    }
  }

  /**
   * Whether the domain has a mail server (MX record). True does NOT mean the mailbox exists.
   * Null when the lookup failed for another reason (try again later).
   */
  async mx(domain: string): Promise<boolean | null> {
    try {
      const records = await Promise.race([
        dns.resolveMx(domain),
        new Promise<never>((_, reject) =>
          setTimeout(() => {
            reject(new Error('MX lookup timed out'));
          }, MX_TIMEOUT_MS).unref(),
        ),
      ]);
      return records.length > 0;
    } catch (error) {
      const code = (error as { code?: string }).code;
      return code === 'ENOTFOUND' || code === 'ENODATA' ? false : null;
    }
  }

  /** Waits between two requests to the same site (at most 1 per second). */
  pause(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
