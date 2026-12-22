import { mentions } from '../insights/skills';

/** The parts of a story a prompt needs. */
export interface StoryForPrompt {
  title: string;
  situation: string;
  task: string;
  action: string;
  result: string;
  reflection: string;
  tags: string[];
}

/** At most this many stories go into one prompt, so it stays short. */
export const STORIES_PER_PROMPT = 5;

/** One story as prompt text: its title and tags, then S, T, A, R (and the reflection, if any). */
export function storyText(story: StoryForPrompt): string {
  const tags = story.tags.length ? ` [${story.tags.join(', ')}]` : '';
  const parts = [
    ['Situation', story.situation],
    ['Task', story.task],
    ['Action', story.action],
    ['Result', story.result],
    ['Reflection', story.reflection],
  ]
    .filter(([, text]) => text?.trim())
    .map(([label, text]) => `  ${label ?? ''}: ${(text ?? '').trim()}`);
  return [`- ${story.title}${tags}`, ...parts].join('\n');
}

/** How many of your stories show on a job and go into its cover letter. */
export const STORIES_PER_JOB = 3;

/** One story with the job's terms it shows. */
export interface RankedStory<T extends StoryForPrompt = StoryForPrompt> {
  story: T;
  matches: string[];
}

/**
 * Your stories ranked for a job: the most of its skills in a story's tags or text first, then
 * your order (the one changed last first). Each comes with the terms it matched.
 */
export function rankStories<T extends StoryForPrompt>(
  stories: T[],
  jobTerms: string[],
): RankedStory<T>[] {
  const scored = stories.map((story, index) => {
    const text = [
      story.title,
      ...story.tags,
      story.situation,
      story.task,
      story.action,
      story.result,
    ].join('\n');
    return { story, index, matches: jobTerms.filter((term) => mentions(text, term)) };
  });
  return scored
    .sort((a, b) => b.matches.length - a.matches.length || a.index - b.index)
    .map(({ story, matches }) => ({ story, matches }));
}

/**
 * The stories that fit this job best (see rankStories). Stories that show none come last, so a
 * short bank is still used.
 */
export function pickStories(
  stories: StoryForPrompt[],
  jobTerms: string[],
  max = STORIES_PER_PROMPT,
): StoryForPrompt[] {
  return rankStories(stories, jobTerms)
    .slice(0, max)
    .map((s) => s.story);
}

/** The stories that show at least one of the job's terms, at most STORIES_PER_JOB. */
export function jobStories<T extends StoryForPrompt>(
  stories: T[],
  jobTerms: string[],
): RankedStory<T>[] {
  return rankStories(stories, jobTerms)
    .filter((s) => s.matches.length > 0)
    .slice(0, STORIES_PER_JOB);
}

/** Stories for the cover letter as a prompt part, or nothing when there are none. */
export function letterStoriesPart(stories: string[]): string {
  return stories.length
    ? `\n\nMy true stories that fit this job (STAR form). In the cover letter, use one or two of their results as proof, with their numbers exactly as written. Never add facts that are not in them:\n${stories.join('\n')}`
    : '';
}

/** The story bank as a prompt part, or nothing when it is empty. */
export function storiesPart(stories: string[]): string {
  return stories.length
    ? `\n\nMy story bank (true stories in STAR form: situation, task, action, result). Use them for the behavioural answers, keep their facts and numbers as they are, and say which story an answer uses:\n${stories.join('\n')}`
    : '';
}
