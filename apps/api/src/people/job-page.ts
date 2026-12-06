import { htmlToText } from '../gmail/gmail.client';
import { anchors } from './company-pages';
import { nameKey } from './name-key';

/**
 * Job boards and social sites whose terms forbid apps from reading them, or whose pages only
 * repeat what the board already gave us. We never open these, and they are never a company's
 * own website. Matched on any part of the host name, so "de.indeed.com" and "indeed.de" count.
 */
const NEVER_READ = new Set([
  'linkedin',
  'xing',
  'indeed',
  'stepstone',
  'glassdoor',
  'monster',
  'google',
  'arbeitsagentur',
  'adzuna',
  'jooble',
  'kununu',
  'facebook',
  'instagram',
  'twitter',
  'youtube',
  'tiktok',
  'jobware',
  'stellenanzeigen',
  'careerjet',
  'ziprecruiter',
  'simplyhired',
  'joblift',
  'jobrapido',
  'meinestadt',
  'jobsearch',
]);

/**
 * Job systems (ATS) that companies use for their career pages. Their job pages can be read, and
 * often name a contact, but they are never the company's own website.
 */
const ATS = new Set([
  'personio',
  'greenhouse',
  'lever',
  'smartrecruiters',
  'recruitee',
  'workable',
  'myworkdayjobs',
  'workday',
  'successfactors',
  'softgarden',
  'join',
  'ashbyhq',
  'bamboohr',
  'teamtailor',
  'dvinci',
  'onlyfy',
  'rexx-systems',
  'umantis',
  'concludis',
  'jobbase',
  'heyrecruit',
  'arbeitnow',
]);

/** Words in company names that say nothing about which company it is. */
const GENERIC = new Set(
  [
    'gmbh ag se kg kgaa co mbh ug ev inc ltd llc plc bv sa sarl',
    'group gruppe holding international deutschland germany europe services service',
    'solutions consulting technologies technology systems software digital the und and der die das',
  ]
    .join(' ')
    .split(' '),
);

/** Sub-domains that point at a career site, not the company's main site. */
const CAREER_PREFIX = /^(?:www|jobs|job|careers|career|karriere|stellen|join)\./i;

function hostOf(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (!/^https?:$/.test(parsed.protocol)) return null;
    return parsed.hostname.toLowerCase();
  } catch {
    return null;
  }
}

function labels(host: string): string[] {
  return host.split('.').filter(Boolean);
}

/** True for a job board or social site we never open. */
export function neverRead(url: string): boolean {
  const host = hostOf(url);
  return host === null || labels(host).some((label) => NEVER_READ.has(label));
}

function isAts(host: string): boolean {
  return labels(host).some((label) => ATS.has(label));
}

/**
 * The page with the full job ad, to read the contact box at its end. For an Arbeitsagentur job
 * that is the employer's own page (`externeUrl`), because the Arbeitsagentur page itself is
 * built by script and their terms ask apps not to read it. Null when there is nothing we may open.
 */
export function jobPageUrl(job: { url: string | null; raw: unknown }): string | null {
  const raw = job.raw as { externeUrl?: unknown } | null;
  const external = typeof raw?.externeUrl === 'string' ? raw.externeUrl.trim() : '';
  for (const url of [external, job.url ?? '']) {
    if (url && !neverRead(url)) return url;
  }
  return null;
}

/** The words that name this company ("Müller Logistik GmbH" -> "mueller", "logistik"). */
function companyWords(companyName: string): string[] {
  return nameKey(companyName)
    .split(' ')
    .filter((word) => word.length >= 3 && !GENERIC.has(word));
}

/**
 * The company's own website among these links: the first one whose host name holds the
 * company's name, or starts with its first word ("Müller Logistik" -> mueller-logistik.de or
 * mueller.de), skipping job
 * boards and job systems. "jobs.", "karriere." and "www." are taken off, so the result is the
 * main site. Null when none fits: we never guess.
 */
export function websiteFromLinks(companyName: string, links: string[]): string | null {
  const words = companyWords(companyName);
  if (!words.length) return null;
  const joined = words.join('');
  for (const link of links) {
    const host = hostOf(link);
    if (!host || isAts(host) || labels(host).some((l) => NEVER_READ.has(l))) continue;
    const main = host.replace(CAREER_PREFIX, '');
    // The name part of the host: everything before the top-level domain, without dashes.
    const name = labels(main).slice(0, -1).join('').replace(/-/g, '');
    if (name.includes(joined) || name.startsWith(words[0] ?? joined)) {
      return `https://${main}`;
    }
  }
  return null;
}

/** What a job page says about itself in its JobPosting data (most career sites add it for Google). */
export interface PostingData {
  /** The full ad as plain text, or '' when the page has none. */
  text: string;
  /** The employer's website, as the page states it, or null. */
  website: string | null;
}

/** Longest JSON block we parse, so a huge page can't keep the search busy. */
const MAX_JSON = 200_000;

/**
 * The JobPosting data in a page's `<script type="application/ld+json">` blocks. Career sites
 * built by script (Workday, SuccessFactors) usually still carry it, so the full ad and the
 * employer's website can be read without running the page.
 */
export function postingData(html: string): PostingData {
  const lower = html.toLowerCase();
  let at = 0;
  for (let blocks = 0; blocks < 20; blocks++) {
    const open = lower.indexOf('application/ld+json', at);
    if (open < 0) break;
    const start = lower.indexOf('>', open);
    const end = lower.indexOf('</script', start);
    if (start < 0 || end < 0) break;
    at = end;
    const body = html.slice(start + 1, end);
    if (body.length > MAX_JSON) continue;
    let json: unknown;
    try {
      json = JSON.parse(body);
    } catch {
      continue;
    }
    const posting = findPosting(json, 0);
    if (posting) return posting;
  }
  return { text: '', website: null };
}

function findPosting(node: unknown, depth: number): PostingData | null {
  if (depth > 4 || node === null || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findPosting(item, depth + 1);
      if (found) return found;
    }
    return null;
  }
  const record = node as Record<string, unknown>;
  const type = record['@type'];
  const types = Array.isArray(type) ? type : [type];
  if (types.includes('JobPosting')) {
    const description = typeof record.description === 'string' ? record.description : '';
    return { text: htmlToText(description), website: employerSite(record.hiringOrganization) };
  }
  return findPosting(record['@graph'], depth + 1);
}

function employerSite(org: unknown): string | null {
  if (!org || typeof org !== 'object') return null;
  const { sameAs, url } = org as { sameAs?: unknown; url?: unknown };
  const list: unknown[] = [url, ...(Array.isArray(sameAs) ? (sameAs as unknown[]) : [sameAs])];
  for (const value of list) {
    if (typeof value !== 'string') continue;
    const host = hostOf(value);
    if (host && !isAts(host) && !labels(host).some((l) => NEVER_READ.has(l))) {
      return `https://${host.replace(CAREER_PREFIX, '')}`;
    }
  }
  return null;
}

/** Page parts that are never the job ad: menus, header, footer, scripts. */
const SKIP_TAGS = ['nav', 'header', 'footer', 'script', 'style', 'noscript', 'aside'];

/**
 * The job page as text without its menus, header and footer, so a "Kontakt" link in the menu is
 * not read as the ad's contact line. Cut with indexOf, never a pattern over the whole page.
 */
export function pageBodyText(html: string): string {
  let out = html;
  for (const tag of SKIP_TAGS) out = cutTag(out, tag);
  return htmlToText(out);
}

function cutTag(html: string, tag: string): string {
  const lower = html.toLowerCase();
  let out = '';
  let at = 0;
  for (;;) {
    const open = findTag(lower, tag, at);
    if (open < 0) break;
    const close = lower.indexOf(`</${tag}`, open);
    if (close < 0) break;
    const end = lower.indexOf('>', close);
    out += html.slice(at, open);
    at = end < 0 ? html.length : end + 1;
  }
  return out + html.slice(at);
}

/** Where `<tag` starts (and not `<tagsomething`), from `from` on; -1 when it doesn't. */
function findTag(lower: string, tag: string, from: number): number {
  let at = from;
  for (;;) {
    const open = lower.indexOf(`<${tag}`, at);
    if (open < 0) return -1;
    const next = lower.charAt(open + tag.length + 1);
    if (next === '>' || next === ' ' || next === '\n' || next === '\t' || next === '/') return open;
    at = open + 1;
  }
}

/** Every link on the page, as full addresses, for finding the company's website. */
export function pageLinks(html: string, pageUrl: string): string[] {
  const out: string[] = [];
  for (const { href } of anchors(html)) {
    try {
      out.push(new URL(href, pageUrl).toString());
    } catch {
      // Not a link we can read.
    }
  }
  return out;
}
