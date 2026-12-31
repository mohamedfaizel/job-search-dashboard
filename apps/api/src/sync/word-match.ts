/**
 * Words that say how senior a job is, or are just filler. They match almost any title, so a
 * search for "Senior Frontend" must not keep a "Senior Java" job for the word "senior" alone.
 */
const FILLER = new Set([
  'senior',
  'junior',
  'lead',
  'principal',
  'staff',
  'head',
  'mid',
  'level',
  'entry',
  'and',
  'the',
  'for',
  'und',
  'für',
  'mwd',
  'fmd',
  'wmd',
]);

/**
 * Words that name almost any job. "Frontend Developer" keeps "frontend" only, so a Java developer
 * job doesn't fit; a title made of these words alone ("Software Engineer") keeps them.
 */
const GENERIC = new Set([
  'developer',
  'engineer',
  'entwickler',
  'softwareentwickler',
  'software',
  'manager',
  'specialist',
  'consultant',
  'berater',
  'expert',
  'experte',
  'mitarbeiter',
]);

/** The words of a text, lower case, split at spaces and signs ("Front-End (m/w/d)" → front, end). */
function wordsOf(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}+#]+/u)
    .filter(Boolean);
}

/** The words of your job titles that really say what the job is. */
export function titleWords(titles: readonly string[] | undefined): string[] {
  const perTitle = (title: string) => {
    const words = wordsOf(title).filter((w) => w.length >= 3 && !FILLER.has(w));
    const strong = words.filter((w) => !GENERIC.has(w));
    return strong.length ? strong : words;
  };
  return [...new Set((titles ?? []).flatMap(perTitle))];
}

/** Whether `word` is in `text` as a whole word ("react" is in "React-Entwickler", not "reactive"). */
function hasWord(text: string, word: string): boolean {
  return wordsOf(text).includes(word.toLowerCase());
}

/**
 * Boards that need no key match your search loosely: the Federal Employment Agency searches by job
 * group, so "Senior Frontend" brings Java jobs too, and none of them can search by skill. A job
 * fits when its title has one of your title words, or its title or ad names one of your skills.
 * With no words to check (only filler words, no skills), every job fits.
 */
export function fitsWords(
  job: { title: string; description?: string | null },
  titles: readonly string[] | undefined,
  skills: readonly string[] | undefined,
): boolean {
  const words = titleWords(titles);
  const wanted = (skills ?? []).map((s) => s.trim()).filter(Boolean);
  if (words.length === 0 && wanted.length === 0) return true;
  const title = job.title;
  if (words.some((word) => title.toLowerCase().includes(word))) return true;
  const text = `${title}\n${job.description ?? ''}`;
  return wanted.some((skill) =>
    skill.includes(' ') ? text.toLowerCase().includes(skill.toLowerCase()) : hasWord(text, skill),
  );
}
