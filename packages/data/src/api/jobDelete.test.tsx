import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { graphqlClient } from './client';
import { queryKeys } from './hooks';
import { DELETE_JOBS, fetchJobDeleteImpact, JOB_DELETE_IMPACT, useDeleteJobs } from './jobDelete';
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
