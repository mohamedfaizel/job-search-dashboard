/** How many hidden jobs a pattern needs, and which share of its jobs you hid, before a tip. */
export const MIN_HIDDEN = 5;
export const MIN_SHARE = 0.8;
/** The most title tips shown at once. */
export const MAX_TITLE_TIPS = 3;

export const TITLE_WORD = 'TITLE_WORD';
export const FLUENT_GERMAN = 'FLUENT_GERMAN';
export type TipKind = typeof TITLE_WORD | typeof FLUENT_GERMAN;

/** One suggestion: "you hid `hidden` of `total` such jobs". */
export interface Tip {
  kind: TipKind;
  /** The title word (lower case); empty for FLUENT_GERMAN. */
  value: string;
  hidden: number;
  total: number;
}

/** A job on your list, as the tuner needs it. */
export interface TipJob {
  title: string;
  hidden: boolean;
  /** The ad asks for more German than your level. */
  tooMuchGerman: boolean;
}

/** Words that say nothing about the kind of job, in English and German. */
const STOP = new Set([
  'and',
  'for',
  'the',
  'with',
  'all',
  'und',
  'oder',
  'der',
  'die',
  'das',
  'mit',
  'für',
  'fur',
  'in',
  'im',
  'gn',
  'mwd',
  'fmd',
  'wmd',
  'mfd',
  'm/w/d',
  'remote',
  'hybrid',
  'full',
  'time',
  'part',
  'vollzeit',
  'teilzeit',
]);

/** The title's words: lower case, letters (also German ones) and digits, 3 or more long. */
export function titleWords(title: string): Set<string> {
  const words = title
    .toLowerCase()
    .split(/[^\p{L}\p{N}+#]+/u)
    .filter((word) => word.length >= 3 && !STOP.has(word));
  return new Set(words);
}

/**
 * Title words you keep hiding: at least MIN_HIDDEN hidden jobs have the word, and you hid at
 * least MIN_SHARE of all your jobs that have it. Words you search for, words already skipped,
 * and words you answered before are left out. Most hidden first.
 */
export function titleTips(jobs: TipJob[], leaveOut: Set<string>): Tip[] {
  const hidden = new Map<string, number>();
  const total = new Map<string, number>();
  for (const job of jobs) {
    for (const word of titleWords(job.title)) {
      if (leaveOut.has(word)) continue;
      total.set(word, (total.get(word) ?? 0) + 1);
      if (job.hidden) hidden.set(word, (hidden.get(word) ?? 0) + 1);
    }
  }
  return [...hidden.entries()]
    .map(([value, count]) => ({ value, hidden: count, total: total.get(value) ?? count }))
    .filter((tip) => tip.hidden >= MIN_HIDDEN && tip.hidden / tip.total >= MIN_SHARE)
    .sort((a, b) => b.hidden - a.hidden || a.value.localeCompare(b.value))
    .slice(0, MAX_TITLE_TIPS)
    .map((tip) => ({ kind: TITLE_WORD, ...tip }));
}

/** "Skip jobs needing fluent German?": you hid most jobs that ask for more German than you have. */
export function germanTip(jobs: TipJob[]): Tip | null {
  const asking = jobs.filter((job) => job.tooMuchGerman);
  const hidden = asking.filter((job) => job.hidden).length;
  if (hidden < MIN_HIDDEN || hidden / asking.length < MIN_SHARE) return null;
  return { kind: FLUENT_GERMAN, value: '', hidden, total: asking.length };
}

/** The words of your searches' titles and skills: never suggested as words to skip. */
export function searchedWords(lists: string[][]): Set<string> {
  const words = new Set<string>();
  for (const list of lists)
    for (const entry of list) for (const w of titleWords(entry)) words.add(w);
  return words;
}
