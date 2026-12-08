import { sameJobTitle } from '../jobs/jobs.service';

/** Legal forms and filler words left out when two company names are compared. */
const COMPANY_FILLER =
  /\b(?:gmbh|mbh|ag|se|kg|kgaa|ohg|ug|e\.?\s?v|co|inc|ltd|llc|plc|bv|sa|sas|holding|group|gruppe|deutschland|germany)\b/g;

/** "Zalando SE" → "zalando": a company name as two boards' names are compared. */
export function sameCompany(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, ' ')
    .replace(COMPANY_FILLER, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** One name is the other, or holds it ("Zalando" and "Zalando Payments"). */
export function companyMatches(a: string, b: string): boolean {
  const x = sameCompany(a);
  const y = sameCompany(b);
  if (x.length < 2 || y.length < 2) return false;
  return x === y || ` ${y} `.includes(` ${x} `) || ` ${x} `.includes(` ${y} `);
}

/**
 * Is the posting the alert's job? The same title, or, when the email cut the title short, a
 * title that starts with what the email shows.
 */
export function titleMatches(alertTitle: string, truncated: boolean, title: string): boolean {
  const a = sameJobTitle(alertTitle);
  const b = sameJobTitle(title);
  if (a === '' || b === '') return false;
  if (a === b) return true;
  return truncated && a.length >= 8 && b.startsWith(a);
}

/** The posting is in the alert's city, or one of them doesn't say. */
export function placeMatches(city: string | null, location: string | null): boolean {
  if (!city || !location) return true;
  return location.toLowerCase().includes(city.toLowerCase());
}

/** Names a company may have in its career page's address: "Delivery Hero SE" → "deliveryhero". */
export function slugGuesses(company: string): string[] {
  const words = sameCompany(company).split(' ').filter(Boolean);
  if (words.length === 0) return [];
  return [...new Set([words.join(''), words.join('-')])].filter((slug) => slug.length >= 2);
}

const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

/** The user's German level from Profile.languages ("German A2", "Deutsch B1"), or null. */
export function germanLevelOf(languages: string[]): string | null {
  const entry = languages.find((language) => /german|deutsch/i.test(language));
  if (!entry) return null;
  if (/native|mutterspra/i.test(entry)) return 'C2';
  return /\b([ABC][12])\b/i.exec(entry)?.[1]?.toUpperCase() ?? null;
}

/** The ad asks for more German than you have. Unknown on either side is not "more". */
export function needsMoreGerman(asked: string | null, mine: string | null): boolean {
  if (!asked || !mine) return false;
  const a = LEVELS.indexOf(asked.toUpperCase());
  const m = LEVELS.indexOf(mine.toUpperCase());
  return a >= 0 && m >= 0 && a > m;
}

/** A saved search's titles and skip words, as the alert rules need them. */
export interface SearchRules {
  id: number;
  titles: string[];
  excludeTitles: string[];
}

/**
 * The alert email is this search's: its subject ("Backend Developer in Berlin") names one of the
 * search's titles. That is how the app knows which alert is which.
 */
export function subjectMatches(subject: string | null | undefined, titles: string[]): boolean {
  const said = ` ${sameJobTitle(subject ?? '')} `;
  if (said.trim() === '') return false;
  return titles.some((title) => {
    const want = sameJobTitle(title);
    return want.length >= 2 && said.includes(` ${want} `);
  });
}

/**
 * The skip words for a job from one alert email: your "Jobs I never want" words, plus those of
 * the searches its subject names, or of all your searches when it names none.
 */
export function excludedFor(
  subject: string | null | undefined,
  searches: SearchRules[],
  never: readonly string[] = [],
): string[] {
  const mine = searches.filter((search) => subjectMatches(subject, search.titles));
  return [
    ...new Set(
      [...never, ...(mine.length > 0 ? mine : searches).flatMap((search) => search.excludeTitles)]
        .map((word) => word.trim().toLowerCase())
        .filter(Boolean),
    ),
  ];
}

/** The most "Jobs I never want" words you can keep, and the longest one. */
export const NEVER_MAX_WORDS = 100;
export const NEVER_MAX_LENGTH = 60;

/** Trims, lower-cases and de-duplicates the words, keeping their order. */
export function cleanNeverWords(words: readonly string[]): string[] {
  return [...new Set(words.map((word) => word.trim().toLowerCase()).filter(Boolean))];
}
