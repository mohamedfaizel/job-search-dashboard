import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { graphqlClient } from './client';
import { queryKeys } from './hooks';
import {
  DELETE_JOBS,
  fetchJobDeleteImpact,
  JOB_CLEANUP,
  JOB_DELETE_IMPACT,
  jobCleanupKey,
  SET_JOB_CLEANUP,
  useDeleteJobs,
  useJobCleanup,
  useSetJobCleanup,
} from './jobDelete';
import { peopleKeys } from './people';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('deleting jobs', () => {
  it('asks what a delete also removes', async () => {
    const impact = { jobs: 2, untouched: 1, tracked: 1, kits: 0, contacts: 0, messages: 0 };
    const request = vi
      .spyOn(graphqlClient, 'request')
      .mockResolvedValue({ jobDeleteImpact: impact });

    expect(await fetchJobDeleteImpact(['a', 'b'])).toEqual(impact);
    expect(request).toHaveBeenCalledWith(JOB_DELETE_IMPACT, { ids: ['a', 'b'] });
  });

  it('deletes and refreshes the jobs and the People counts', async () => {
    const request = vi.spyOn(graphqlClient, 'request').mockResolvedValue({ deleteJobs: 2 });
    const queryClient = new QueryClient();
    const refresh = vi.spyOn(queryClient, 'invalidateQueries');
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useDeleteJobs(), { wrapper });

    let deleted = 0;
    await act(async () => {
      deleted = await result.current.mutateAsync(['a', 'b']);
    });

    expect(deleted).toBe(2);
    expect(request).toHaveBeenCalledWith(DELETE_JOBS, { ids: ['a', 'b'] });
    expect(refresh).toHaveBeenCalledWith({ queryKey: queryKeys.jobs });
    expect(refresh).toHaveBeenCalledWith({ queryKey: peopleKeys.counts });
  });
});

describe('job clean-up settings', () => {
  const cleanup = {
    days: 7,
    skippedDays: 60,
    lastRunAt: null,
    lastRemoved: null,
    dueTonight: 4,
    waitsForWarning: true,
  };

  function setup() {
    const queryClient = new QueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    return { queryClient, wrapper };
  }

  it('reads the settings', async () => {
    const request = vi.spyOn(graphqlClient, 'request').mockResolvedValue({ jobCleanup: cleanup });
    const { wrapper } = setup();
    const { result } = renderHook(() => useJobCleanup(), { wrapper });

    await waitFor(() => {
      expect(result.current.data).toEqual(cleanup);
    });
    expect(request).toHaveBeenCalledWith(JOB_CLEANUP);
  });

  it('saves both choices and keeps the answer', async () => {
    const saved = { ...cleanup, days: null };
    const request = vi.spyOn(graphqlClient, 'request').mockResolvedValue({ setJobCleanup: saved });
    const { queryClient, wrapper } = setup();
    const { result } = renderHook(() => useSetJobCleanup(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync({ days: null, skippedDays: 60 });
    });

    expect(request).toHaveBeenCalledWith(SET_JOB_CLEANUP, {
      input: { days: null, skippedDays: 60 },
    });
    expect(queryClient.getQueryData(jobCleanupKey)).toEqual(saved);
  });
});
