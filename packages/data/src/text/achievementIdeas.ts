/**
 * Achievements from your resume, without AI: the lines that hold a number ("Cut load time by
 * 40%", "Led a team of 6"). They are only offered: you tick the true ones and save them to your
 * achievements bank. Dates, phone numbers, emails and links are left out.
 */

/** At most this many ideas at once, so the list stays short. */
export const ACHIEVEMENT_IDEAS_MAX = 8;

/** A bank needs this many facts to count as done in the set-up steps. */
export const ACHIEVEMENTS_NEEDED = 3;

const BULLET = /^[\s•●▪◦‣\-–—*·>]+/;
/** "2019 – 2022", "03/2020 - heute", "Jan 2021 – Present": a date range, not an achievement. */
const DATE_LINE =
  /^(\w+\.?\s+)?\d{1,2}?[./]?\d{2,4}\s*[-–—]\s*(\w+\.?\s+)?(\d{1,2}[./])?(\d{2,4}|present|today|now|heute|jetzt)\b/i;
const CONTACT = /@|https?:|www\.|\+\d{2}|\b\d{3,}[\s/-]\d{3,}/i;

/** The facts already in the bank, one per line. */
export const bankLines = (bank: string): string[] =>
  bank
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

const key = (line: string) => line.toLowerCase().replace(/\W+/g, ' ').trim();

/** The resume lines that could go in your achievements bank, not in it yet. */
export function achievementIdeas(resumeText: string, bank: string): string[] {
  const have = new Set(bankLines(bank).map(key));
  const ideas = new Map<string, string>();
  for (const raw of resumeText.split('\n')) {
    const line = raw.replace(BULLET, '').trim();
    const words = line.split(/\s+/).length;
    if (!/\d/.test(line) || words < 4 || line.length > 220) continue;
    if (DATE_LINE.test(line) || CONTACT.test(line)) continue;
    const k = key(line);
    if (!have.has(k) && !ideas.has(k)) ideas.set(k, line);
    if (ideas.size >= ACHIEVEMENT_IDEAS_MAX) break;
  }
  return [...ideas.values()];
}

/** The bank with the ticked lines added at the end. */
export const withAchievements = (bank: string, lines: string[]): string =>
  [...bankLines(bank), ...lines].join('\n');
