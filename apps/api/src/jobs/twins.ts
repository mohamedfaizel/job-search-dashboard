import { JobSource } from '../generated/prisma/enums';
import type { MappedJob } from '../jobhunter/jobhunter.mapper';

const DAY_MS = 24 * 60 * 60 * 1000;

/** "Backend-Entwickler (m/w/d)" → "backend entwickler": how two boards' titles are compared. */
export function sameJobTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/\((?:[a-z*]{1,2}\s*[/|,]\s*){1,4}[a-z*]{1,2}\)|\(all genders?\)|\(gn\)|\(x\)/g, ' ')
    .replace(/[^\p{L}\p{N}+#]+/gu, ' ')
    .trim();
}

/** Letters without accents, so "München" and "Munchen" compare the same. */
const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

// Words a company name may or may not carry, e.g. "SAP SE" and "SAP" are one company.
const LEGAL_FORMS = new Set([
  'gmbh',
  'mbh',
  'ag',
  'se',
  'kg',
  'kgaa',
  'co',
  'ug',
  'ev',
  'inc',
  'ltd',
  'llc',
  'plc',
  'corp',
  'corporation',
  'limited',
  'bv',
  'nv',
  'sa',
  'sas',
  'srl',
  'spa',
  'ab',
  'as',
  'oy',
  'group',
  'holding',
]);

/** "Zalando SE" and "zalando" → "zalando": how two boards' company names are compared. */
export function sameCompany(name: string): string {
  const words = plain(name)
    .replace(/&/g, ' ')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  // Drop legal forms from the end only, so "AS Software" keeps its "as".
  while (words.length > 1 && LEGAL_FORMS.has(words.at(-1) ?? '')) words.pop();
  return words.join(' ');
}

// English and German names of the same city.
const CITY_NAMES: Record<string, string> = {
  munich: 'munchen',
  cologne: 'koln',
  nuremberg: 'nurnberg',
  'frankfurt am main': 'frankfurt',
  'frankfurt main': 'frankfurt',
  vienna: 'wien',
  zurich: 'zurich',
  hanover: 'hannover',
};

/** "Berlin, Germany" and "berlin" → "berlin"; "Munich" → "munchen". */
export function sameCityName(city: string): string {
  const first = plain(city.split(',')[0] ?? '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
  return CITY_NAMES[first] ?? first;
}

/** Two cities match when both name the same one, or when one of them names none. */
export const sameCity = (a: string | null | undefined, b: string | null | undefined) =>
  !a?.trim() || !b?.trim() || sameCityName(a) === sameCityName(b);

/** Two postings are one job when company and title match (and the city, see `sameCity`). */
export const twinKey = (company: string, title: string) =>
  `${sameCompany(company)}|${sameJobTitle(title)}`;

/** The board a posting came from, e.g. "adzuna" or "LinkedIn", compared without case. */
export const boardOf = (job: { provider?: string | null; source: string }) =>
  (job.provider ?? job.source).toLowerCase();

/**
 * Sources that collect postings from many boards. They can give one job twice under two ids
 * (a repost, or the same job in two countries), so their own twins count as one job too. A
 * company page or the Arbeitsagentur with the same title twice means two openings.
 */
const AGGREGATORS = new Set<string>([JobSource.JOBHUNTER, JobSource.THEJOBSAPI, JobSource.JSEARCH]);

/** Whether two postings with the same company, title and city may be one job. */
export const mayBeTwins = (a: { source: string }, b: { source: string }) =>
  a.source !== b.source || AGGREGATORS.has(a.source);

/** A link compared without "www.", the end slash or tracking after "?utm_". */
export function sameUrl(url: string | null | undefined): string | null {
  if (!url?.trim()) return null;
  return url
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\/(www\.)?/, '')
    .replace(/[?&]utm_[^#]*$/, '')
    .replace(/\/+$/, '');
}

/**
 * Whether a posting is older than the search's "Posted" days. Every board gets this check after
 * the fetch, because some only filter roughly (a 7-day window for "3 days") or not at all.
 * A posting with no date was given the time we first saw it, so it passes.
 */
export function tooOld(job: { postedAt?: unknown }, maxAgeDays: number, now: Date): boolean {
  const posted = job.postedAt instanceof Date ? job.postedAt : new Date(String(job.postedAt));
  if (Number.isNaN(posted.getTime())) return false;
  return posted.getTime() < now.getTime() - maxAgeDays * DAY_MS;
}

export interface BatchTwins {
  /** The postings to save, one per job. */
  kept: MappedJob[];
  /** By kept posting id, the other boards that also gave it in this batch. */
  boards: Map<string, string[]>;
  /** How many postings were a twin of another one in the same batch. */
  dropped: number;
}

/**
 * One fetch can give the same job twice: one page twice, two boards in one run, or an
 * aggregator's repost. Keeps the first and notes the other boards on it.
 */
export function twinsInBatch(postings: MappedJob[]): BatchTwins {
  const kept: MappedJob[] = [];
  const boards = new Map<string, string[]>();
  const byKey = new Map<string, MappedJob[]>();
  const byUrl = new Map<string, MappedJob>();
  const seenIds = new Set<string>();
  let dropped = 0;
  for (const posting of postings) {
    const { job, company } = posting;
    const url = sameUrl(job.url);
    const key = twinKey(company.name, job.title);
    // The same id twice is one posting read twice, not a twin.
    if (seenIds.has(job.externalId)) continue;
    const first =
      (url ? byUrl.get(url) : undefined) ??
      byKey
        .get(key)
        ?.find((other) => mayBeTwins(other.job, job) && sameCity(other.job.city, job.city));
    if (first) {
      dropped += 1;
      const board = boardOf(job);
      const added = boards.get(first.job.externalId) ?? [];
      if (board !== boardOf(first.job) && !added.includes(board)) {
        boards.set(first.job.externalId, [...added, board]);
      }
      continue;
    }
    kept.push(posting);
    seenIds.add(job.externalId);
    if (url) byUrl.set(url, posting);
    byKey.set(key, [...(byKey.get(key) ?? []), posting]);
  }
  return { kept, boards, dropped };
}
