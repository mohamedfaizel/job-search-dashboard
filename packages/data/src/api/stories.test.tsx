import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { graphqlClient } from './client';
import { jobInsightsKey } from './insights';
import { DRAFT_STORY, SET_JOB_STORIES, STORY_DRAFTS } from './operations';
import { useSetAchievements } from './setupProgress';
import { useDraftStory, useSetJobStories, useStoryDrafts } from './stories';
import type { Profile } from './types';

afterEach(() => {
  vi.restoreAllMocks();
});

function wrap() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { queryClient, wrapper };
}

const draft = {
  line: 'Led 12 reports',
  title: 'Led 12 reports',
  situation: '',
  task: '',
  action: '',
  result: 'Led 12 reports',
  reflection: '',
  tags: [],
  missing: ['situation', 'task', 'action'],
  ai: false,
};

describe('story automation hooks', () => {
  it('loads story drafts without the dismissed lines', async () => {
    const request = vi.spyOn(graphqlClient, 'request').mockResolvedValue({ storyDrafts: [draft] });
    const { wrapper } = wrap();
    const { result } = renderHook(() => useStoryDrafts(['x']), { wrapper });
    await waitFor(() => {
      expect(result.current.data).toEqual([draft]);
    });
    expect(request).toHaveBeenCalledWith(STORY_DRAFTS, { dismissed: ['x'] });
  });

  it('drafts one story', async () => {
    const request = vi.spyOn(graphqlClient, 'request').mockResolvedValue({ draftStory: draft });
    const { wrapper } = wrap();
    const { result } = renderHook(() => useDraftStory(), { wrapper });
    await act(async () => {
      expect(await result.current.mutateAsync('Led 12 reports')).toEqual(draft);
    });
    expect(request).toHaveBeenCalledWith(DRAFT_STORY, { line: 'Led 12 reports' });
  });

  it('turns stories in the letter off and keeps the new insights', async () => {
    const insights = { jobId: 'j1', storiesInLetter: false };
    const request = vi
      .spyOn(graphqlClient, 'request')
      .mockResolvedValue({ setJobStories: insights });
    const { queryClient, wrapper } = wrap();
    const { result } = renderHook(() => useSetJobStories(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ jobId: 'j1', on: false });
    });
    expect(request).toHaveBeenCalledWith(SET_JOB_STORIES, { jobId: 'j1', on: false });
    expect(queryClient.getQueryData(jobInsightsKey('j1'))).toEqual(insights);
  });

  it('saves the whole achievements bank', async () => {
    const request = vi
      .spyOn(graphqlClient, 'request')
      .mockResolvedValue({ updateProfile: { achievements: 'A\nB' } });
    const { wrapper } = wrap();
    const { result } = renderHook(() => useSetAchievements(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({
        profile: { achievements: 'A' } as unknown as Profile,
        achievements: 'A\nB',
      });
    });
    expect(request).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ input: expect.objectContaining({ achievements: 'A\nB' }) }),
    );
  });
});
