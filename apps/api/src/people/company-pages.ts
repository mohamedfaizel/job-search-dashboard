import type { ContactRoleKind } from '../generated/prisma/client';
import { htmlToText } from '../gmail/gmail.client';
import { roleKindFromTitle } from './indicators';
import type { AdContact } from './job-ad-contacts';
import {
  adLines,
  contactsFromAd,
  emailFor,
  namesIn,
  titleAfter,
  titleLine,
} from './job-ad-contacts';
import { nameKey } from './name-key';

/** The kinds of company pages we read, in the order they are read. */
export type PageKind = 'IMPRESSUM' | 'TEAM' | 'CAREER';

/** How many pages of each kind one run reads (with the home page: 6 pages at most). */
export const PAGES_PER_KIND: Record<PageKind, number> = { IMPRESSUM: 1, TEAM: 2, CAREER: 2 };

const KIND_WORDS: [PageKind, RegExp][] = [
  ['IMPRESSUM', /impressum|imprint|legal[-_ ]?notice|anbieterkennzeichnung/iu],
  [
    'TEAM',
    /\bteam\b|ueber-uns|über uns|über-uns|about|management|leadership|people|ansprechpartner/iu,
  ],
  ['CAREER', /karriere|career|jobs|stellen|join-us|join us/iu],
];

/** A person found on a company page, with the role kind for sorting. */
export interface PageContact extends AdContact {
  roleKind: ContactRoleKind;
}

/** The site's home address (scheme and host) for a website someone typed. */
export function siteOrigin(website: string): string | null {
  const raw = website.trim();
  if (!raw) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    return `${url.protocol}//${url.host}`;
  } catch {
    return null;
  }
}

function sameSite(a: string, b: string): boolean {
  const bare = (host: string) => host.toLowerCase().replace(/^www\./, '');
  return bare(a) === bare(b);
}

/**
 * Links on the home page to the company's own Impressum, team and career pages. Only links to
 * the same site count; nothing is guessed except the usual Impressum address when none is linked.
 */
export function findPageLinks(html: string, pageUrl: string): Map<PageKind, string[]> {
  const base = new URL(pageUrl);
  const found = new Map<PageKind, string[]>();
  for (const { href, text } of anchors(html)) {
    let url: URL;
    try {
      url = new URL(href, base);
    } catch {
      continue;
    }
    if (!/^https?:$/.test(url.protocol) || !sameSite(url.hostname, base.hostname)) continue;
    url.hash = '';
    const label = `${decodeURIComponent(url.pathname)} ${text}`;
    const kind = KIND_WORDS.find(([, words]) => words.test(label))?.[0];
    if (!kind) continue;
    const list = found.get(kind) ?? [];
    const link = url.toString();
    if (!list.includes(link) && list.length < PAGES_PER_KIND[kind]) list.push(link);
    found.set(kind, list);
  }
  if (!found.has('IMPRESSUM')) found.set('IMPRESSUM', [new URL('/impressum', base).toString()]);
  return found;
}

/** Every <a href="..."> with its text, read with indexOf (no regular expression on the page). */
export function anchors(html: string): { href: string; text: string }[] {
  const out: { href: string; text: string }[] = [];
  const lower = html.toLowerCase();
  let at = 0;
  while (out.length < 500) {
    const open = lower.indexOf('<a', at);
    if (open < 0) break;
    const tagEnd = lower.indexOf('>', open);
    const close = lower.indexOf('</a', tagEnd);
    if (tagEnd < 0 || close < 0) break;
    const href = attribute(html.slice(open, tagEnd), 'href');
    if (href) out.push({ href, text: htmlToText(html.slice(tagEnd + 1, close)).trim() });
    at = close + 3;
  }
  return out;
}

function attribute(tag: string, name: string): string | null {
  const at = tag.toLowerCase().indexOf(`${name}=`);
  if (at < 0) return null;
  const quote = tag.charAt(at + name.length + 1);
  const start = at + name.length + 2;
  if (quote !== '"' && quote !== "'") return null;
  const end = tag.indexOf(quote, start);
  return end < 0 ? null : tag.slice(start, end).replace(/&amp;/g, '&');
}

/** "Geschäftsführer: Max Muster, Erika Beispiel" and the like, in German and English. */
const LEGAL_LABEL =
  /geschäftsführ|geschaeftsfuehr|vertreten durch|vertretungsberechtigt|managing director|vorstand|inhaber|represented by|ceo\b/iu;

/**
 * The people an Impressum names as the company's legal representatives. They are kept as
 * LEGAL: they run the company, they are not the hiring manager for this job.
 */
export function peopleFromImpressum(html: string, companyName: string): PageContact[] {
  const lines = adLines(html);
  const companyWords = wordsOf(companyName);
  const found = new Map<string, PageContact>();
  for (const [i, line] of lines.entries()) {
    if (!LEGAL_LABEL.test(line)) continue;
    const colon = line.indexOf(':');
    const label = (colon >= 0 ? line.slice(0, colon) : line).trim();
    // The names are after the colon, or on the next line when the label stands alone.
    const sameLine = colon >= 0 && line.slice(colon + 1).trim() !== '';
    const nameLine = sameLine ? line.slice(colon + 1) : (lines[i + 1] ?? '');
    const quote = sameLine ? line : `${line}\n${lines[i + 1] ?? ''}`;
    for (const name of namesIn(nameLine, companyWords)) {
      const key = nameKey(name.text);
      if (found.has(key)) continue;
      found.set(key, {
        name: name.text,
        nameKey: key,
        title: label.length <= 40 ? label : null,
        email: null,
        quote,
        roleKind: 'LEGAL',
      });
    }
  }
  return [...found.values()].slice(0, 5);
}

/**
 * People on a team or about page: a name with a role next to it ("Anna Schmidt – Head of
 * Engineering", or the role on the line under the name). A name without a role is skipped: we
 * could not say who they are.
 */
export function peopleFromTeamPage(html: string, companyName: string): PageContact[] {
  const lines = adLines(html);
  const companyWords = wordsOf(companyName);
  const found = new Map<string, PageContact>();
  for (const [i, line] of lines.entries()) {
    if (found.size >= 15) break;
    const names = namesIn(line, companyWords);
    if (names.length !== 1 || line.length > 120) continue;
    const [name] = names;
    if (!name) continue;
    const key = nameKey(name.text);
    if (found.has(key)) continue;
    const inLine = titleAfter(line, name.end);
    const below = inLine ? null : titleLine(lines[i + 1]);
    const title = inLine ?? below;
    if (!title) continue;
    const window = lines.slice(i, i + 3);
    const emailAt = emailFor(window, key);
    const last = Math.max(below ? 1 : 0, emailAt?.offset ?? 0);
    found.set(key, {
      name: name.text,
      nameKey: key,
      title,
      email: emailAt?.email ?? null,
      quote: window.slice(0, last + 1).join('\n'),
      roleKind: roleKindFromTitle(title),
    });
  }
  return [...found.values()];
}

/** A career page names its contact like a job ad does. */
export function peopleFromCareerPage(html: string, companyName: string): PageContact[] {
  return contactsFromAd(html, companyName).map((c) => ({
    ...c,
    roleKind: roleKindFromTitle(c.title),
  }));
}

function wordsOf(companyName: string): Set<string> {
  return new Set(nameKey(companyName).split(' ').filter(Boolean));
}
