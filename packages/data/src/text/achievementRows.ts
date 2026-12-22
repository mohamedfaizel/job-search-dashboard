import { bankLines } from './achievementIdeas';

/**
 * Helpers for the Achievements list: the bank is still saved as text, one fact per line, and
 * these change one line at a time. Web and phone share them.
 */

/** "40%", "4 h", "12", "50,000", "10k": a number as written, with a short unit after it. */
const NUMBER =
  /(?<![\p{L}\p{N}])\d+(?:[.,]\d+)*(?:\s?(?:%|k\b|m\b|h\b|min\b|x\b|€|\$|hours?\b|days?\b|weeks?\b|months?\b|years?\b|Stunden\b|Tage?\b|Monate?\b|Jahre?\b))?/giu;

/** The numbers in a line, as written, at most 2 ("4 h", "40 min"). Years like 2023 are left out. */
export function numbersIn(line: string): string[] {
  return [...line.matchAll(NUMBER)]
    .map((m) => m[0].trim())
    .filter((n) => !/^(?:19|20)\d{2}$/.test(n))
    .slice(0, 2);
}

/** Pasted text as facts: one per line, without list marks and empty lines. */
export function pastedLines(text: string): string[] {
  return bankLines(text.replace(/^[\s•●▪◦‣\-–—*·>]+/gm, ''));
}

/** The bank with the new lines added at the end, skipping ones it already has. */
export function addLines(bank: string, lines: string[]): string {
  const have = bankLines(bank);
  const seen = new Set(have.map(lineKey));
  const added = lines.filter((line) => {
    const k = lineKey(line);
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return [...have, ...added].join('\n');
}

/** The bank with line `index` changed (an empty text removes it). */
export function setLine(bank: string, index: number, text: string): string {
  const lines = bankLines(bank);
  if (index < 0 || index >= lines.length) return lines.join('\n');
  const clean = text.trim();
  if (clean) lines[index] = clean;
  else lines.splice(index, 1);
  return lines.join('\n');
}

/** The bank with line `from` moved to place `to`. */
export function moveLine(bank: string, from: number, to: number): string {
  const lines = bankLines(bank);
  if (from < 0 || from >= lines.length || to < 0 || to >= lines.length) return lines.join('\n');
  const [line] = lines.splice(from, 1);
  lines.splice(to, 0, line ?? '');
  return lines.join('\n');
}

/** One spelling of a line for "is it the same?": small letters, letters and digits only. */
export const lineKey = (line: string) =>
  line
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** The story parts that can hold a fact. */
interface StoryText {
  title: string;
  situation: string;
  task: string;
  action: string;
  result: string;
}

/** True when one of your stories already tells this line (its title or a part holds it). */
export function toldByStory(line: string, stories: StoryText[]): boolean {
  const key = lineKey(line);
  if (!key) return false;
  return stories.some((story) =>
    [story.title, story.situation, story.task, story.action, story.result].some((part) =>
      lineKey(part).includes(key),
    ),
  );
}
