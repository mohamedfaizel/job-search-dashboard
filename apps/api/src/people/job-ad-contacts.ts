import { htmlToText } from '../gmail/gmail.client';
import { nameKey } from './name-key';

/** A person named in a job ad, with the exact lines they were read from. */
export interface AdContact {
  /** As written, without "Frau" or "Herr" ("Dr. Anna Schmidt"). */
  name: string;
  nameKey: string;
  /** Their role when the ad gives it ("Senior Recruiterin"), else null. */
  title: string | null;
  /** Only an address printed next to the name that belongs to that person. */
  email: string | null;
  /** The ad's own words: the lines from the "contact" line to the name (and title or email). */
  quote: string;
}

/** At most this many people from one ad: more means we are reading something else. */
const MAX_CONTACTS = 5;
/** How many lines after a "contact" line can still hold the name. */
const WINDOW = 3;
const MAX_QUOTE = 400;
const MAX_TITLE = 80;

/** A line that introduces the person to contact, in German or English. */
const TRIGGER =
  /\b(?:ansprechpartner(?:in)?|ansprechperson|kontaktperson|kontakt|fragen|wende dich|wenden sie sich|melde dich|contact|questions|reach out|recruiter(?:in)?|talent acquisition|hiring manager)\b/iu;

/** Words that start with a capital but are never part of a person's name. */
const NOT_NAME = new Set(
  [
    'ihr ihre ihren dein deine deinen unser unsere euer eure your our my the a an',
    'ansprechpartner ansprechpartnerin ansprechperson kontakt kontaktperson contact person',
    'fragen frage questions question bewerbung bewerbungen application applications',
    'bei für mit von an zu sie du wir uns ihnen dir dich please bitte gerne gern und and or oder',
    'team teams lead leader head human resources talent acquisition recruiting recruiter',
    'recruiterin partner partnerin manager managerin senior junior personal personalabteilung',
    'abteilung people culture hiring hr director engineering tech it',
    'telefon tel phone mobil mobile mail email e fax web www',
    'gmbh ag se kg co mbh ug inc ltd llc',
    'hast haben habt noch dann freuen freut freue melde meld wende wenden reach out schreib',
    'schreibe schreiben send sende senden call ruf rufe herzlich viele liebe grüße best regards',
    'montag dienstag mittwoch donnerstag freitag monday tuesday wednesday thursday friday',
  ]
    .join(' ')
    .split(' '),
);

/** Words of a role, so a line next to the name is only taken as their title when it is one. */
const ROLE_WORD =
  /recruit|talent|\bhr\b|human|personal|people|manager|lead|leiter|head|chief|\bc[tetfo]o\b|director|direktor|geschäftsführ|gründer|founder|engineering|entwicklung|partner|referent|specialist|spezialist|coordinator|koordinator|assistent|owner|inhaber/iu;

const SALUTATION = String.raw`(?:(?:Frau|Herrn?|Mrs?\.?|Ms\.?)\s+)?`;
const ACADEMIC = String.raw`(?:(?:Dr|Prof)\.\s*)*`;
const WORD = String.raw`\p{Lu}[\p{Ll}'’]+(?:-\p{Lu}[\p{Ll}]+)?`;
const PARTICLE = String.raw`(?:(?:von|van|de|der|den|zu|di|da|del|le)\s+)*`;
/** "Frau Dr. Anna-Lena von Schmidt": group 1 is the name without "Frau". */
const NAME = new RegExp(
  `${SALUTATION}(${ACADEMIC}${WORD}(?:\\s+${PARTICLE}${WORD}){1,2})(?![\\p{L}])`,
  'gu',
);
const EMAIL_PART = /^[\p{L}0-9._%+-]+$/u;
const TOP_DOMAIN = /^[a-z]{2,}$/i;
const HAS_EMAIL = /\S@\S/u;

/** The ad as plain text lines (some sources save HTML). */
export function adLines(description: string): string[] {
  const text = /<[a-z][^>]*>/i.test(description) ? htmlToText(description) : description;
  return text
    .replace(/\r/g, '')
    .replace(/[\u00a0\u2007\u202f]/g, ' ')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter((line) => line.length > 0);
}

/**
 * Finds the people a job ad names as its contact ("Ihre Ansprechpartnerin: Anna Schmidt",
 * "Questions? Reach out to John Doe, Talent Acquisition"). Rules only, no AI: a name counts only
 * when it is in or just after a contact line. Nothing is guessed: an email address is kept only
 * when the ad prints it and it belongs to that person (not jobs@...).
 */
export function contactsFromAd(description: string | null, companyName = ''): AdContact[] {
  if (!description?.trim()) return [];
  const lines = adLines(description);
  const companyWords = new Set(nameKey(companyName).split(' ').filter(Boolean));
  const found = new Map<string, AdContact>();
  for (let i = 0; i < lines.length && found.size < MAX_CONTACTS; i++) {
    if (!TRIGGER.test(lines[i] ?? '')) continue;
    const window = lines.slice(i, i + WINDOW + 1);
    for (const [offset, line] of window.entries()) {
      for (const name of namesIn(line, companyWords)) {
        const key = nameKey(name.text);
        if (found.has(key) || found.size >= MAX_CONTACTS) continue;
        const inLine = titleAfter(line, name.end);
        const below = inLine ? null : titleLine(window[offset + 1]);
        const emailAt = emailFor(window, key);
        const last = Math.max(below ? offset + 1 : offset, emailAt?.offset ?? 0);
        found.set(key, {
          name: name.text,
          nameKey: key,
          title: inLine ?? below,
          email: emailAt?.email ?? null,
          quote: window
            .slice(0, last + 1)
            .join('\n')
            .slice(0, MAX_QUOTE),
        });
      }
    }
  }
  return [...found.values()];
}

/** Names in one line; words that are never names (and the company's own words) are left out. */
export function namesIn(line: string, companyWords: Set<string>): { text: string; end: number }[] {
  // Blank out words that can't be names, keeping every position, so "Ihre Ansprechpartnerin
  // Anna Schmidt" only leaves "Anna Schmidt" to match.
  const masked = line.replace(/[\p{L}'’-]+/gu, (word) => {
    const key = nameKey(word);
    const drop = NOT_NAME.has(word.toLowerCase()) || (key !== '' && companyWords.has(key));
    return drop ? ' '.repeat(word.length) : word;
  });
  const names: { text: string; end: number }[] = [];
  for (const match of masked.matchAll(NAME)) {
    const core = match[1] ?? '';
    const start = match.index + match[0].length - core.length;
    const text = line.slice(start, start + core.length).replace(/\s+/g, ' ');
    if (nameKey(text).split(' ').length >= 2) names.push({ text, end: start + core.length });
  }
  return names;
}

/** "Anna Schmidt, Senior Recruiterin" or "Anna Schmidt (Head of Engineering)". */
export function titleAfter(line: string, end: number): string | null {
  // Read by hand, not with one big pattern, so a long line can't make it slow.
  const rest = line.slice(end).trimStart();
  const opener = rest.charAt(0);
  if (!',|–—-('.includes(opener) || opener === '') return null;
  const body = rest.slice(1);
  if (opener === '(') {
    const close = body.indexOf(')');
    return cleanTitle(close < 0 ? body : body.slice(0, close));
  }
  let stop = body.length;
  for (const mark of [',', '|', ';', '(', '. ']) {
    const at = body.indexOf(mark);
    if (at >= 0 && at < stop) stop = at;
  }
  return cleanTitle(body.slice(0, stop));
}

/** The line under the name, when it is a role ("Senior Recruiterin"). */
export function titleLine(line: string | undefined): string | null {
  if (!line || HAS_EMAIL.test(line) || /\d{4,}/.test(line)) return null;
  return cleanTitle(line);
}

function cleanTitle(text: string | undefined): string | null {
  const title = trimEnd(text?.trim() ?? '', '.:;');
  if (!title || title.length > MAX_TITLE || !ROLE_WORD.test(title)) return null;
  return title;
}

/** An address in the window whose name part has the person's first or last name in it. */
export function emailFor(window: string[], key: string): { email: string; offset: number } | null {
  const parts = key.split(' ').filter((p) => p.length >= 3);
  for (const [offset, line] of window.entries()) {
    for (const email of emailsIn(line)) {
      const local = nameKey(email.split('@')[0]?.replace(/[._-]/g, ' ') ?? '').replace(/ /g, '');
      if (parts.some((p) => local.includes(p))) return { email, offset };
    }
  }
  return null;
}

/** Email addresses printed in a line, checked piece by piece (no backtracking pattern). */
function emailsIn(line: string): string[] {
  const found: string[] = [];
  for (const raw of line.split(/[\s,;:<>()[\]"'·|]+/u)) {
    const token = trimEnd(raw, '.').toLowerCase();
    const [local, domain, extra] = token.split('@');
    if (!local || !domain || extra !== undefined) continue;
    const dot = domain.lastIndexOf('.');
    if (dot <= 0 || !EMAIL_PART.test(local) || !EMAIL_PART.test(domain)) continue;
    if (TOP_DOMAIN.test(domain.slice(dot + 1))) found.push(token);
  }
  return found;
}

/** The text without these characters at its end ("Recruiterin." -> "Recruiterin"). */
function trimEnd(text: string, chars: string): string {
  let end = text.length;
  while (end > 0 && chars.includes(text.charAt(end - 1))) end--;
  return text.slice(0, end);
}
