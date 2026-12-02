import { htmlToText } from '../gmail/gmail.client';

/** A job read from one page: what the Add-a-job-by-hand form needs. */
export interface JobDraft {
  title: string;
  companyName: string;
  url: string;
  city: string | null;
  /** Two-letter code, e.g. "DE". */
  countryCode: string | null;
  workplace: 'REMOTE' | 'HYBRID' | 'ONSITE' | null;
  description: string | null;
}

/**
 * Job boards whose rules forbid apps from reading their pages. The app never fetches these: the
 * "+ Job Hunter" button in the user's own browser is the way in.
 */
const BLOCKED_HOSTS = [
  'linkedin.com',
  'indeed.com',
  'indeed.de',
  'stepstone.de',
  'stepstone.com',
  'xing.com',
  'glassdoor.com',
  'glassdoor.de',
  'monster.de',
  'monster.com',
];

/** True when the link is on a job board that forbids apps (also its sub-domains). */
export function isBlockedHost(host: string): boolean {
  const h = host.toLowerCase().replace(/\.$/, '');
  return BLOCKED_HOSTS.some((blocked) => h === blocked || h.endsWith(`.${blocked}`));
}

const COUNTRY_NAMES: Record<string, string> = {
  germany: 'DE',
  deutschland: 'DE',
  austria: 'AT',
  österreich: 'AT',
  switzerland: 'CH',
  schweiz: 'CH',
  netherlands: 'NL',
  'united kingdom': 'GB',
  'united states': 'US',
  france: 'FR',
  spain: 'ES',
  italy: 'IT',
  poland: 'PL',
};

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type Obj = Record<string, Json>;

const isObj = (v: Json | undefined): v is Obj =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const first = (v: Json | undefined): Json | undefined => (Array.isArray(v) ? v[0] : v);
const text = (v: Json | undefined): string | null => {
  const one = first(v);
  if (typeof one === 'string') return one.trim() || null;
  if (typeof one === 'number') return String(one);
  if (isObj(one)) return text(one['name']);
  return null;
};

/** Every JSON-LD block of the page, as parsed values. Broken blocks are skipped. */
function jsonLdBlocks(html: string): Json[] {
  const out: Json[] = [];
  const lower = html.toLowerCase();
  let at = 0;
  for (;;) {
    const open = lower.indexOf('<script', at);
    if (open < 0) break;
    const close = lower.indexOf('>', open);
    const end = lower.indexOf('</script', close);
    if (close < 0 || end < 0) break;
    at = end + 8;
    if (!lower.slice(open, close).includes('application/ld+json')) continue;
    try {
      out.push(JSON.parse(html.slice(close + 1, end)) as Json);
    } catch {
      // Some sites write invalid JSON-LD; the next block may still be fine.
    }
  }
  return out;
}

/** The first JobPosting in the blocks, also inside arrays and "@graph". */
function findPosting(values: Json[]): Obj | null {
  const queue = [...values];
  while (queue.length > 0) {
    const v = queue.shift();
    if (Array.isArray(v)) queue.push(...v);
    else if (isObj(v)) {
      const type = v['@type'];
      const types = Array.isArray(type) ? type : [type];
      if (types.includes('JobPosting')) return v;
      if (v['@graph']) queue.push(v['@graph']);
    }
  }
  return null;
}

function countryCode(raw: string | null): string | null {
  if (!raw) return null;
  const v = raw.trim();
  if (/^[A-Za-z]{2}$/.test(v)) return v.toUpperCase();
  return COUNTRY_NAMES[v.toLowerCase()] ?? null;
}

/** Descriptions are HTML inside JSON (sometimes escaped twice): plain text, blank lines kept short. */
export function plainText(html: string): string {
  const unescaped = html.replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  return htmlToText(unescaped)
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * The job built into the page as schema.org JobPosting data (Personio, Greenhouse, Lever,
 * Workday, SAP and the Arbeitsagentur all write it for Google Jobs). Null when there is none or
 * it lacks a title or company.
 */
export function jobFromJsonLd(html: string, url: string): JobDraft | null {
  const posting = findPosting(jsonLdBlocks(html));
  if (!posting) return null;
  const title = text(posting['title']);
  const companyName = text(posting['hiringOrganization']);
  if (!title || !companyName) return null;
  const place = first(posting['jobLocation']);
  const address = isObj(place) ? place['address'] : undefined;
  const addr = isObj(first(address)) ? (first(address) as Obj) : null;
  const remote = text(posting['jobLocationType'])?.toUpperCase() === 'TELECOMMUTE';
  const description = text(posting['description']);
  return {
    title: plainText(title),
    companyName: plainText(companyName),
    url: text(posting['url']) ?? url,
    city: addr ? text(addr['addressLocality']) : null,
    countryCode: addr ? countryCode(text(addr['addressCountry'])) : null,
    workplace: remote ? 'REMOTE' : null,
    description: description ? plainText(description) : null,
  };
}

/** The page as plain text for the AI, cut to a size that keeps the call cheap. */
export function pageText(html: string, max = 12_000): string {
  const body = /<body[\s>]/i.exec(html);
  const text = htmlToText(body ? html.slice(body.index) : html)
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return text.length > max ? text.slice(0, max) : text;
}

/** The prompt that asks the user's AI to pick out the job fields from the page text. */
export function extractPrompt(url: string, text: string): string {
  return [
    'Below is the text of one job ad web page. Pick out the job and answer with JSON only, no other text:',
    '{"title": string, "company": string, "city": string|null, "country": two-letter code|null, "workplace": "REMOTE"|"HYBRID"|"ONSITE"|null, "description": string}',
    'description = the full ad text (tasks, profile, benefits) exactly as written, without menus, cookie notes or other jobs.',
    'If the page is not one job ad (a login page, a list of jobs, an error), answer {"title": null}.',
    `Page link: ${url}`,
    '---',
    text,
  ].join('\n');
}

/** The AI's answer as a draft, or null when it found no job. Tolerates text around the JSON. */
export function draftFromAnswer(answer: string, url: string): JobDraft | null {
  const start = answer.indexOf('{');
  const end = answer.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  let v: Json;
  try {
    v = JSON.parse(answer.slice(start, end + 1)) as Json;
  } catch {
    return null;
  }
  if (!isObj(v)) return null;
  const title = text(v['title']);
  const companyName = text(v['company']);
  if (!title || !companyName) return null;
  const workplace = text(v['workplace'])?.toUpperCase();
  return {
    title,
    companyName,
    url,
    city: text(v['city']),
    countryCode: countryCode(text(v['country'])),
    workplace:
      workplace === 'REMOTE' || workplace === 'HYBRID' || workplace === 'ONSITE' ? workplace : null,
    description: text(v['description']),
  };
}

/** What a page shows that the free reading (no AI) uses. */
export interface PageHints {
  url: string;
  /** The browser tab's title, e.g. "Data Analyst - Acme GmbH - Berlin | Indeed.com". */
  title: string;
  /** The page's main heading (h1). */
  heading?: string | null;
  /** The company name as the job site shows it. */
  company?: string | null;
  /** The place as the job site shows it, e.g. "Berlin, Germany". */
  place?: string | null;
  /** The og:title and og:site_name of the page. */
  ogTitle?: string | null;
  siteName?: string | null;
  /** The page's visible text. */
  text: string;
}

/** Job board names that end a tab title and are never the company. */
const SITE_WORDS =
  /^(linkedin|indeed(\.com|\.de)?|stepstone(\.de)?|xing|glassdoor|monster|jobs?|karriere|careers?)$/i;

const clean = (v: string | null | undefined): string => (v ?? '').replace(/\s+/g, ' ').trim();

/** A tab title (spaces already collapsed) cut at " | ", without the job site's name at its end. */
function tabParts(title: string): string[] {
  const parts = title.split(/ [|–—·] /).filter(Boolean);
  const last = parts.at(-1) ?? '';
  const site = SITE_WORDS.test(last) || /\.[a-z]{2,3}$/i.test(last) || parts.length >= 3;
  return parts.length > 1 && site ? parts.slice(0, -1) : parts;
}

/** Headings job sites put over the ad text, never the job's title. */
const GENERIC_HEADING =
  /^(?:vollständige stellenbeschreibung|stellenbeschreibung|jobbeschreibung|full job description|job description|job details|about the job|über den job|über die stelle|deine aufgaben|your tasks)$/i;

/** A place, not a company: "20355 Hamburg", "Remote", "Berlin, Deutschland". */
export function looksLikePlace(text: string): boolean {
  return (
    /^\d{4,5}(?: |$)/.test(text) ||
    /^(?:remote|hybrid|home ?office|homeoffice)\b/i.test(text) ||
    /, (?:deutschland|germany|österreich|austria|schweiz|switzerland)$/i.test(text)
  );
}

interface FromTitle {
  title: string;
  company: string;
  place: string;
}

/** "Title, Company, Place", or "Title, Place" when the second part is a place (Indeed). */
function byPosition(parts: string[]): FromTitle {
  const [title = '', second = '', third = ''] = parts;
  return looksLikePlace(second)
    ? { title, company: '', place: second }
    : { title, company: second, place: third };
}

/**
 * Title, company and place out of a tab title. Knows the usual patterns:
 * "Acme hiring Data Analyst in Berlin" (LinkedIn), "Data Analyst bei Acme in Berlin" or
 * "... at Acme" (StepStone, XING and many career pages), "Data Analyst - Acme - Berlin" (Indeed),
 * "Data Analyst | Acme | Site".
 */
export function readTabTitle(raw: string): FromTitle {
  const parts = tabParts(clean(raw));
  if (parts.length >= 2) return byPosition(parts);
  const title = parts[0] ?? '';
  const hiring = /^(.+?) hiring (.+?)(?: in (.+))?$/i.exec(title);
  if (hiring) return { company: hiring[1] ?? '', title: hiring[2] ?? '', place: hiring[3] ?? '' };
  const at = /^(.+?) (?:bei|at|@) (.+?)(?: in (.+))?$/i.exec(title);
  if (at) return { title: at[1] ?? '', company: at[2] ?? '', place: at[3] ?? '' };
  const dashed = title.split(/ - /).filter((part) => !SITE_WORDS.test(part));
  if (dashed.length >= 2) return byPosition(dashed);
  return { title, company: '', place: '' };
}

/** Remote, hybrid or on-site, when the ad says it plainly. */
export function workplaceIn(text: string): JobDraft['workplace'] {
  if (/\bhybrid\b/i.test(text)) return 'HYBRID';
  if (/\b(remote|home[- ]?office|fully remote|100 ?% remote)\b/i.test(text)) return 'REMOTE';
  return null;
}

/** "Berlin, Germany" as city and country code. */
function splitPlace(place: string): { city: string | null; countryCode: string | null } {
  const parts = place
    .split(/[,·]/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return { city: null, countryCode: null };
  const country = countryCode(parts.at(-1) ?? null);
  const city = parts[0] ?? '';
  return {
    city: /^(remote|hybrid|homeoffice)$/i.test(city) ? null : city.slice(0, 100),
    countryCode: country,
  };
}

/**
 * The free reading: the job out of what the page shows, without AI. The job site's own boxes
 * (heading, company, place) win, then the tab title. Title or company is empty when the page
 * didn't show it: the form then asks for it.
 */
export function jobFromHints(hints: PageHints): JobDraft {
  const tab = readTabTitle(hints.title);
  const og = readTabTitle(hints.ogTitle ?? '');
  const heading = clean(hints.heading);
  const usable = heading.length > 2 && heading.length < 200 && !GENERIC_HEADING.test(heading);
  const title = (usable ? heading : '') || tab.title || og.title;
  const site = clean(hints.siteName);
  // A place in the company box (some sites put it there) counts as the place.
  const shown = clean(hints.company);
  const shownPlace = looksLikePlace(shown) ? shown : '';
  const company =
    (shownPlace ? '' : shown) || tab.company || og.company || (SITE_WORDS.test(site) ? '' : site);
  const place = clean(hints.place) || shownPlace || tab.place || og.place;
  const description = plainText(hints.text).slice(0, 20_000);
  return {
    title: title.slice(0, 300),
    companyName: company.slice(0, 200),
    url: hints.url,
    ...splitPlace(place),
    workplace: workplaceIn(`${place}\n${description.slice(0, 3000)}`),
    description: description || null,
  };
}

const metaContent = (html: string, property: string): string | null => {
  const tag = new RegExp(`<meta[^>]+(?:property|name)=["']${property}["'][^>]*>`, 'i').exec(html);
  const value = tag ? /content=["']([^"']*)["']/i.exec(tag[0]) : null;
  return value ? htmlToText(value[1] ?? '') : null;
};

/** The free reading of a fetched page (Auto-add from a link). */
export function jobFromHtml(html: string, url: string): JobDraft {
  const tab = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const h1 = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html);
  return jobFromHints({
    url,
    title: tab ? htmlToText(tab[1] ?? '') : '',
    heading: h1 ? htmlToText(h1[1] ?? '') : null,
    ogTitle: metaContent(html, 'og:title'),
    siteName: metaContent(html, 'og:site_name'),
    text: pageText(html, 20_000),
  });
}
