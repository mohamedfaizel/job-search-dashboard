import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { alertJobsKey, chromeJobsKey } from './alertJobs';
import { graphqlClient } from './client';
import { queryKeys, useSetJobHidden, useUpdateJobStatus } from './hooks';
import { notificationsKey } from './notifications';

afterEach(() => {
  vi.restoreAllMocks();
});

function setup() {
  const queryClient = new QueryClient();
  const refresh = vi.spyOn(queryClient, 'invalidateQueries');
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { refresh, wrapper };
}

// Every list that can show a job must refresh when it is hidden or marked applied.
const LISTS = [queryKeys.jobs, chromeJobsKey, alertJobsKey, notificationsKey];

describe('hiding a job and marking it applied', () => {
  it('refreshes the table, Apply queue, one-click jobs and notifications when hidden', async () => {
    vi.spyOn(graphqlClient, 'request').mockResolvedValue({ hideJob: true });
    const { refresh, wrapper } = setup();
    const { result } = renderHook(() => useSetJobHidden(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync({ id: 'a', hidden: true });
    });

    for (const queryKey of LISTS) expect(refresh).toHaveBeenCalledWith({ queryKey });
  });

  it('refreshes the same lists when marked applied', async () => {
    vi.spyOn(graphqlClient, 'request').mockResolvedValue({
      updateJobStatus: { id: 'a', applicationStatus: 'APPLIED' },
    });
    const { refresh, wrapper } = setup();
    const { result } = renderHook(() => useUpdateJobStatus(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync({ id: 'a', status: 'APPLIED' });
    });

    for (const queryKey of LISTS) expect(refresh).toHaveBeenCalledWith({ queryKey });
  });
});
