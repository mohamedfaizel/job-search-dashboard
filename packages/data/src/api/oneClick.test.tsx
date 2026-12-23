import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { graphqlClient } from './client';
import { DELETE_JOBS } from './jobDelete';
import { useOneClick } from './oneClick';

afterEach(() => {
  vi.restoreAllMocks();
});

const job = { ref: 'js-1', jobId: 'job-1', url: 'https://x.example/1', title: 'Dev', company: 'A' };

function render() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return renderHook(() => useOneClick(), { wrapper });
}

describe('useOneClick', () => {
  it('opens and closes the skip box with Skip title', async () => {
    vi.spyOn(graphqlClient, 'request').mockResolvedValue({
      chromeJobs: { total: 1, batch: [job] },
    });
    const { result } = render();
    await waitFor(() => {
      expect(result.current.total).toBe(1);
    });
    expect(result.current.list).toEqual([job]);
    expect(result.current.hidden).toBe(false);
    expect(result.current.skipOpen).toBe(false);

    act(() => {
      result.current.toggleSkip();
    });
    expect(result.current.skipOpen).toBe(true);
    expect(result.current.removed).toBeNull();
    act(() => {
      result.current.toggleSkip();
    });
    expect(result.current.skipOpen).toBe(false);
  });

  it('opens the box naming the job a ✕ removed, until it closes', async () => {
    const request = vi
      .spyOn(graphqlClient, 'request')
      .mockImplementation((query: unknown) =>
        Promise.resolve(
          query === DELETE_JOBS ? { deleteJobs: 1 } : { chromeJobs: { total: 0, batch: [] } },
        ),
      );
    const { result } = render();
    await waitFor(() => {
      expect(result.current.jobs.isSuccess).toBe(true);
    });
    expect(result.current.hidden).toBe(true);

    act(() => {
      result.current.removeJob(job);
    });
    await waitFor(() => {
      expect(result.current.removed).toBe('Dev');
    });
    expect(request).toHaveBeenCalledWith(DELETE_JOBS, { ids: ['job-1'] });
    expect(result.current.skipOpen).toBe(true);
    expect(result.current.hidden).toBe(false);

    act(() => {
      result.current.closeSkip();
    });
    expect(result.current.removed).toBeNull();
    expect(result.current.hidden).toBe(true);
  });
});
