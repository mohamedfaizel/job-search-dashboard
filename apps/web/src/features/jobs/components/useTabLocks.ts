import { useMyApiKeys, useMyProfile } from '@jobsearch/data';
import type { Tab } from './JobDetailsDialog';

/** Why a tab shows a small gold lock: what it needs that you have not added yet. */
export type TabLock = 'resume' | 'ai' | 'people';

const AI_KINDS = new Set(['ANTHROPIC', 'OPENAI', 'GEMINI', 'NOVA']);
const PEOPLE_KINDS = new Set(['HUNTER', 'BRAVE']);

/**
 * The locks of the job popup's tabs. A tab never hides: Fit needs your resume, the AI score needs
 * an AI key, and People (when it is on for you) a Hunter or Brave key. Click it and the tab says
 * what is missing with one button.
 */
export function useTabLocks(peopleOn: boolean): Partial<Record<Tab, TabLock>> {
  const profile = useMyProfile().data;
  const keys = useMyApiKeys().data;
  // Nothing is known yet: no locks, rather than a lock that flashes away.
  if (!profile || !keys) return {};
  const kinds = new Set(keys.map((key) => key.kind));
  const hasResume = !!profile.resumeFileName || profile.resumeText.trim() !== '';
  const locks: Partial<Record<Tab, TabLock>> = {};
  if (!hasResume) locks.fit = 'resume';
  if (![...kinds].some((kind) => AI_KINDS.has(kind))) locks.match = 'ai';
  if (peopleOn && ![...kinds].some((kind) => PEOPLE_KINDS.has(kind))) locks.people = 'people';
  return locks;
}
