import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { graphqlClient } from './client';
import { jobInsightsKey, jobInsightsPrefix } from './insights';
import {
  DELETE_STORY,
  DRAFT_STORY,
  SAVE_STORY,
  SET_JOB_STORIES,
  STORIES,
  STORY_DRAFTS,
} from './operations';
import type { JobInsights, Story, StoryDraft, StoryInput } from './types';

export const storiesKey = ['stories'] as const;
export const storyDraftsKey = ['storyDrafts'] as const;

/**
 * Story ideas from your achievements and resume lines with numbers that no story tells yet.
 * Lines you dismissed (✕) are left out. Free, nothing is saved.
 */
export function useStoryDrafts(dismissed: string[], enabled = true) {
  return useQuery({
    queryKey: [...storyDraftsKey, dismissed],
    enabled,
    queryFn: async () =>
      (await graphqlClient.request<{ storyDrafts: StoryDraft[] }>(STORY_DRAFTS, { dismissed }))
        .storyDrafts,
  });
}

/**
 * A full draft for one line, to open in the story form: by your AI when you have a key, else
 * the free draft. Nothing is saved.
 */
export function useDraftStory() {
  return useMutation({
    mutationFn: async (line: string) =>
      (await graphqlClient.request<{ draftStory: StoryDraft }>(DRAFT_STORY, { line })).draftStory,
  });
}

/** Turns "Use my stories in the cover letter" on or off for one job. */
export function useSetJobStories() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (vars: { jobId: string; on: boolean }) =>
      (await graphqlClient.request<{ setJobStories: JobInsights }>(SET_JOB_STORIES, vars))
        .setJobStories,
    onSuccess: (insights) => {
      queryClient.setQueryData(jobInsightsKey(insights.jobId), insights);
    },
  });
}

/** Your story bank, the story changed last first. */
export function useStories() {
  return useQuery({
    queryKey: storiesKey,
    queryFn: async () => (await graphqlClient.request<{ stories: Story[] }>(STORIES)).stories,
  });
}

/**
 * Adds a story (no id) or changes one. The interview prep prompt uses your stories, so the job
 * insights are read again.
 */
export function useSaveStory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: StoryInput) =>
      (await graphqlClient.request<{ saveStory: Story }>(SAVE_STORY, { input })).saveStory,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: storiesKey });
      void queryClient.invalidateQueries({ queryKey: storyDraftsKey });
      void queryClient.invalidateQueries({ queryKey: jobInsightsPrefix });
    },
  });
}

export function useDeleteStory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      await graphqlClient.request(DELETE_STORY, { id });
      return id;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: storiesKey });
      void queryClient.invalidateQueries({ queryKey: storyDraftsKey });
      void queryClient.invalidateQueries({ queryKey: jobInsightsPrefix });
    },
  });
}
