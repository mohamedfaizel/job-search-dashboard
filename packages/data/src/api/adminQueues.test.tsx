import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { adminQueuesKey, useAdminQueues, useFailedJobAction } from './admin';
import { graphqlClient } from './client';
import { REMOVE_FAILED_JOB, RETRY_FAILED_JOB } from './operations';

const queues = {
  driver: 'bullmq',
  redisOk: true,
  redisMemory: 3,
  lagSeconds: 0,
  workers: 2,
  lastBeatAt: null,
  alarm: false,
  queues: [],
  failed: [],
};

function setup() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { queryClient, wrapper };
}

describe('Admin › Queues hooks', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reads the queues, and only when asked to', async () => {
    const request = vi.spyOn(graphqlClient, 'request').mockResolvedValue({ adminQueues: queues });
    const { wrapper } = setup();
    renderHook(() => useAdminQueues(false), { wrapper });
    expect(request).not.toHaveBeenCalled();
    const { result } = renderHook(() => useAdminQueues(), { wrapper });
    await waitFor(() => {
      expect(result.current.data).toEqual(queues);
    });
  });

  it.each([
    ['retry', RETRY_FAILED_JOB],
    ['remove', REMOVE_FAILED_JOB],
  ] as const)('%s sends the job id and counts again', async (action, operation) => {
    const request = vi.spyOn(graphqlClient, 'request').mockResolvedValue({});
    const { queryClient, wrapper } = setup();
    const refresh = vi.spyOn(queryClient, 'invalidateQueries');
    const { result } = renderHook(() => useFailedJobAction(action), { wrapper });
    await act(async () => {
      await result.current.mutateAsync(7);
    });
    expect(request).toHaveBeenCalledWith(operation, { id: 7 });
    expect(refresh).toHaveBeenCalledWith({ queryKey: adminQueuesKey });
  });
});
