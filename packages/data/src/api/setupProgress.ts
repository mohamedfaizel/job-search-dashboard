import { useMutation } from '@tanstack/react-query';
import { ACHIEVEMENTS_NEEDED, bankLines, withAchievements } from '../text/achievementIdeas';
import { useDocumentStyle } from './documents';
import { useGmailStatus } from './gmail';
import { useSavedSearches } from './hooks';
import { useMyPoolKey } from './keyPool';
import { useMessageTemplates } from './messageTemplates';
import { usePeopleEnabled } from './people';
import { profileToInput, useMyProfile, useUpdateProfile } from './profile';
import { useMyApiKeys } from './settings';
import { useStories } from './stories';
import type { ApiKey, AutopilotRules, MyPoolKey, Profile, SavedSearch } from './types';

/** The set-up steps, in the order the ring lists them. */
export const SETUP_STEPS = [
  'resume',
  'design',
  'personal',
  'ai',
  'sources',
  'achievements',
  'stories',
  'templates',
  'autopilot',
  'people',
  'google',
] as const;

/** The steps a new account must do first, one after the other, before My Jobs opens. */
export const MUST_STEPS = ['resume', 'personal', 'ai'] as const;
export type SetupStepId = (typeof SETUP_STEPS)[number];

export interface SetupStep {
  id: SetupStepId;
  done: boolean;
  /** Achievements: how many facts the bank has. */
  count?: number;
  /** Personal details: how many of the fields are filled, and which are still empty. */
  filled?: number;
  of?: number;
  missing?: PersonalField[];
}

export interface SetupProgress {
  steps: SetupStep[];
  done: number;
  total: number;
  /** 0 to 100. */
  percent: number;
}

/** Keys that count as "your AI" (Gemini's free tier counts). */
const AI_KEYS = new Set(['ANTHROPIC', 'OPENAI', 'GEMINI', 'NOVA']);

/** The personal details forms ask for most: all six count, so the step says which are empty. */
export const PERSONAL_FIELDS = [
  'firstName',
  'lastName',
  'phone',
  'address',
  'workPermit',
  'languages',
] as const;
export type PersonalField = (typeof PERSONAL_FIELDS)[number];

/** Keys that find people (People tab): Hunter's work emails or Brave's LinkedIn search. */
const PEOPLE_KEYS = new Set(['HUNTER', 'BRAVE']);

function personalMissing(profile: Profile | null | undefined): PersonalField[] {
  if (!profile) return [...PERSONAL_FIELDS];
  return PERSONAL_FIELDS.filter((field) =>
    field === 'languages' ? profile.languages.length === 0 : profile[field].trim() === '',
  );
}

export interface SetupInput {
  profile: Profile | null | undefined;
  keys: ApiKey[] | undefined;
  poolKey: MyPoolKey | undefined;
  searches: SavedSearch[] | undefined;
  /** How many Google (Gmail) accounts are connected. */
  googleAccounts?: number;
  /** People finder is on for you: then a Hunter or Brave key is a step too. */
  people?: boolean;
  /** How many stories your story bank has. */
  stories?: number;
  /** How many message templates you saved. */
  templates?: number;
  /** You picked your resume design once (it is the default for every Apply kit). */
  design?: boolean;
}

/**
 * How far your set-up is, worked out from what you already saved: no extra storage. Job sources
 * count as done with a JobsPipe key (your own or one lent from the Key pool) or with any saved
 * search, because a search with only free sources is a real choice too.
 */
export function setupProgress({
  profile,
  keys = [],
  poolKey,
  searches = [],
  googleAccounts = 0,
  people = false,
  stories = 0,
  templates = 0,
  design = false,
}: SetupInput): SetupProgress {
  const kinds = new Set(keys.map((key) => key.kind));
  const facts = profile ? bankLines(profile.achievements).length : 0;
  const missing = personalMissing(profile);
  const done: Record<SetupStepId, boolean> = {
    resume: Boolean(profile?.resumeFileName ?? profile?.resumeText.trim()),
    design,
    achievements: facts >= ACHIEVEMENTS_NEEDED,
    personal: missing.length === 0,
    ai: [...kinds].some((kind) => AI_KEYS.has(kind)),
    sources: kinds.has('JOBHUNTER') || poolKey?.state === 'APPROVED' || searches.length > 0,
    stories: stories > 0,
    templates: templates > 0,
    autopilot: searches.some((search) => search.autopilot),
    people: [...kinds].some((kind) => PEOPLE_KEYS.has(kind)),
    google: googleAccounts > 0,
  };
  const steps: SetupStep[] = SETUP_STEPS.filter((id) => id !== 'people' || people).map((id) => {
    if (id === 'achievements') return { id, done: done[id], count: facts };
    if (id === 'personal') {
      const of = PERSONAL_FIELDS.length;
      return { id, done: done[id], filled: of - missing.length, of, missing };
    }
    return { id, done: done[id] };
  });
  const count = steps.filter((step) => step.done).length;
  return {
    steps,
    done: count,
    total: steps.length,
    percent: Math.round((count / steps.length) * 100),
  };
}

/** Your set-up progress, for the header ring, the Welcome page and the phone's Me tab. */
export function useSetupProgress(): { progress: SetupProgress; loading: boolean } {
  const profile = useMyProfile();
  const keys = useMyApiKeys();
  const pool = useMyPoolKey();
  const searches = useSavedSearches();
  const google = useGmailStatus();
  const people = usePeopleEnabled();
  const stories = useStories();
  const templates = useMessageTemplates();
  const style = useDocumentStyle();
  return {
    progress: setupProgress({
      profile: profile.data,
      keys: keys.data,
      poolKey: pool.data,
      searches: searches.data,
      googleAccounts: google.data?.accounts.length ?? 0,
      people: people.data === true,
      stories: stories.data?.length ?? 0,
      templates: templates.data?.length ?? 0,
      design: style.data?.picked === true,
    }),
    loading: profile.isPending || keys.isPending || searches.isPending,
  };
}

/** Adds ticked resume lines to your achievements bank, keeping the rest of your profile. */
export function useSaveAchievements() {
  const update = useUpdateProfile();
  return useMutation({
    mutationFn: ({ profile, lines }: { profile: Profile; lines: string[] }) =>
      update.mutateAsync({
        ...profileToInput(profile),
        achievements: withAchievements(profile.achievements, lines),
      }),
  });
}

/** Saves the whole achievements bank text (the Achievements list changes one line at a time). */
export function useSetAchievements() {
  const update = useUpdateProfile();
  return useMutation({
    mutationFn: ({ profile, achievements }: { profile: Profile; achievements: string }) =>
      update.mutateAsync({ ...profileToInput(profile), achievements }),
  });
}

/** A saved search's Autopilot rules as they are, with Autopilot switched on. */
export function autopilotOn(search: SavedSearch): AutopilotRules & { id: number } {
  return {
    id: search.id,
    autopilot: true,
    autoQueueFitMin: search.autoQueueFitMin,
    autoQueueNeedsVisa: search.autoQueueNeedsVisa,
    autoHideFitBelow: search.autoHideFitBelow,
    autoQueueMaxPerDay: search.autoQueueMaxPerDay,
    autoKits: search.autoKits,
    kitScoreTarget: search.kitScoreTarget,
  };
}
