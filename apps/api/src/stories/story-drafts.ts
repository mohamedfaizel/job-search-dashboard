import { factCheck } from '../insights/fact-check';
import { achievementLines } from '../insights/prompt';
import { mentions } from '../insights/skills';
import type { StoryForPrompt } from './story-prompt';

/** At most this many suggestions are shown at once, so the list stays short. */
export const MAX_DRAFTS = 8;
/** At most this many skill tags on a draft. */
export const MAX_DRAFT_TAGS = 5;
/** A draft title is cut at a word near this length. */
const TITLE_LENGTH = 80;

/** The STAR parts a draft can fill, in order. */
export const DRAFT_PARTS = ['situation', 'task', 'action', 'result', 'reflection'] as const;
export type DraftPart = (typeof DRAFT_PARTS)[number];

/** A story the app wrote for you to check. It is never saved until you press ✓. */
export interface StoryDraft {
  /** The true line it comes from: an achievements line or a resume line with a number. */
  line: string;
  title: string;
  situation: string;
  task: string;
  action: string;
  result: string;
  reflection: string;
  tags: string[];
  /** The STAR parts still empty, so the form can ask you to fill them. */
  missing: DraftPart[];
  /** True when your AI wrote it; false for the free draft. */
  ai: boolean;
}

const BULLET = /^\s*(?:[-*•–▪●]|\d+[.)])\s+/;
/** Lines that are dates, contact details or headings, not achievements. */
const DATE_LINE = /^\(?\s*(?:\w+\.?\s+)?(?:19|20)\d{2}\s*(?:[-–]|to|bis)/i;
const CONTACT = /@|https?:|www\.|\+\d{2}|linkedin|github\.com|phone|tel[.:]/i;

/** One spelling of a line for "is it the same?": small letters, letters and digits only. */
export const lineKey = (line: string) =>
  line
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/**
 * Resume lines that read like an achievement: they hold a number, have a few words and are not a
 * date, contact or very long line. The same rule as "Save these to your achievements?".
 */
export function resumeFactLines(resumeText: string): string[] {
  return resumeText
    .split(/\r?\n/)
    .map((raw) => raw.replace(BULLET, '').trim())
    .filter(
      (line) =>
        /\d/.test(line) &&
        line.split(/\s+/).length >= 4 &&
        line.length <= 220 &&
        !DATE_LINE.test(line) &&
        !CONTACT.test(line),
    );
}

/** True when a story already tells this line: its title or one of its parts holds it. */
export function toldBy(line: string, stories: StoryForPrompt[]): boolean {
  const key = lineKey(line);
  if (!key) return true;
  return stories.some((story) =>
    [story.title, story.situation, story.task, story.action, story.result].some((part) =>
      lineKey(part).includes(key),
    ),
  );
}

/** A short title from a line: the line itself, cut at a word, without a trailing full stop. */
export function draftTitle(line: string): string {
  const clean = line.replace(/[.;:]+$/, '').trim();
  if (clean.length <= TITLE_LENGTH) return clean;
  const cut = clean.slice(0, TITLE_LENGTH);
  const space = cut.lastIndexOf(' ');
  return `${(space > 40 ? cut.slice(0, space) : cut).trim()}…`;
}

/** Your profile skills that the text names, at most MAX_DRAFT_TAGS. */
export function skillTags(text: string, skills: string[]): string[] {
  return skills.filter((skill) => mentions(text, skill)).slice(0, MAX_DRAFT_TAGS);
}

const missingOf = (draft: Pick<StoryDraft, DraftPart>): DraftPart[] =>
  // The reflection is optional, so it never counts as missing.
  DRAFT_PARTS.filter((part) => part !== 'reflection' && !draft[part].trim());

/** The free draft: the line is the result, with a title and your skills as tags. */
export function freeDraft(line: string, skills: string[]): StoryDraft {
  const parts = { situation: '', task: '', action: '', result: line, reflection: '' };
  return {
    line,
    title: draftTitle(line),
    ...parts,
    tags: skillTags(line, skills),
    missing: missingOf(parts),
    ai: false,
  };
}

export interface DraftSources {
  achievements: string;
  resumeText: string;
  skills: string[];
  stories: StoryForPrompt[];
}

/**
 * Story ideas from what you already saved: your achievements first (you said they are true),
 * then resume lines with a number. Lines a story already tells, and lines you dismissed, are left
 * out. Free: no AI.
 */
export function storyDrafts(sources: DraftSources, dismissed: string[] = []): StoryDraft[] {
  const skip = new Set(dismissed.map(lineKey));
  const seen = new Set<string>();
  const drafts: StoryDraft[] = [];
  for (const line of [
    ...achievementLines(sources.achievements),
    ...resumeFactLines(sources.resumeText),
  ]) {
    const key = lineKey(line);
    if (!key || seen.has(key) || skip.has(key) || toldBy(line, sources.stories)) continue;
    seen.add(key);
    drafts.push(freeDraft(line, sources.skills));
    if (drafts.length >= MAX_DRAFTS) break;
  }
  return drafts;
}

/**
 * The prompt for a full STAR draft. It holds only your own text: the line, your resume and your
 * achievements. No names of other people go in.
 */
export function storyDraftPrompt(line: string, resumeText: string, achievements: string): string {
  return `Help me turn one true line of my CV into an interview story in STAR form (situation, task, action, result).

Rules:
- Use only facts from the line, my resume and my achievements below. Never invent employers, projects, tools, people, dates or numbers.
- When a part is not supported by my text, leave it as an empty string. An empty part is better than a guess.
- Keep every number exactly as written.
- Short, plain sentences, first person ("I"), in the language of the line.
- title: at most 10 words, says what I achieved.

The line:
"""
${line}
"""

My resume:
"""
${resumeText.trim() || '(empty)'}
"""

My achievements:
"""
${achievements.trim() || '(empty)'}
"""

Reply with only this JSON, no other text:
{"title":"","situation":"","task":"","action":"","result":"","reflection":""}`;
}

/** The JSON object in an AI answer (it may come in a code fence), or null. */
function jsonIn(text: string): Record<string, unknown> | null {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    const value: unknown = JSON.parse(text.slice(start, end + 1));
    return value && typeof value === 'object' ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const text = (value: unknown, max: number) =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';

/**
 * The AI's draft, checked: a part with a number or language level that is not in your own text
 * is emptied (and asked for again), so a made-up fact never reaches your story bank. Null when
 * the answer is not the JSON asked for.
 */
export function readAiDraft(
  answer: string,
  line: string,
  sources: string[],
  skills: string[],
): StoryDraft | null {
  const json = jsonIn(answer);
  if (!json) return null;
  const parts = Object.fromEntries(
    DRAFT_PARTS.map((part) => {
      const value = text(json[part], 2000);
      const made = factCheck({ resume: value, coverLetter: '', sources, jobSkills: [] });
      return [part, made.length ? '' : value];
    }),
  ) as Record<DraftPart, string>;
  if (!parts.result) parts.result = line;
  const title = text(json['title'], 120);
  const titleOk =
    title && !factCheck({ resume: title, coverLetter: '', sources, jobSkills: [] }).length;
  return {
    line,
    title: titleOk ? title : draftTitle(line),
    ...parts,
    tags: skillTags([line, ...Object.values(parts)].join('\n'), skills),
    missing: missingOf(parts),
    ai: true,
  };
}
