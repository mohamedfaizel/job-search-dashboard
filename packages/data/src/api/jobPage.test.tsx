import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useAddJobFromPage } from './alertJobs';
import { graphqlClient } from './client';
import { queryKeys } from './hooks';
import { READ_JOB_PAGE, UNDO_ADD_JOB, useReadJobPage, useUndoAddJob } from './jobPage';
import { ADD_JOB_FROM_PAGE } from './operations';

function setup() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { queryClient, wrapper };
}

describe('Auto-add from a link hooks', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reads a job page', async () => {
    const draft = { title: 'Dev', companyName: 'Acme', via: 'JOB_INFO' };
    const request = vi.spyOn(graphqlClient, 'request').mockResolvedValue({ readJobPage: draft });
    const { wrapper } = setup();
    const { result } = renderHook(() => useReadJobPage(), { wrapper });
    let got: unknown;
    await act(async () => {
      got = await result.current.mutateAsync('https://x.example/1');
    });
    expect(got).toEqual(draft);
    expect(request).toHaveBeenCalledWith(READ_JOB_PAGE, { url: 'https://x.example/1' });
  });

  it('undoes an added job and refreshes the jobs', async () => {
    const request = vi.spyOn(graphqlClient, 'request').mockResolvedValue({ undoAddJob: true });
    const { queryClient, wrapper } = setup();
    const refresh = vi.spyOn(queryClient, 'invalidateQueries');
    const { result } = renderHook(() => useUndoAddJob(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync('job-1');
    });
    expect(request).toHaveBeenCalledWith(UNDO_ADD_JOB, { id: 'job-1' });
    expect(refresh).toHaveBeenCalledWith({ queryKey: queryKeys.jobs });
  });

  it('sends a page from the + Job Hunter button and refreshes the lists', async () => {
    const done = { jobId: 'j', title: 'Dev', company: 'Acme', outcome: 'ADDED', via: 'AI' };
    const request = vi.spyOn(graphqlClient, 'request').mockResolvedValue({ addJobFromPage: done });
    const { queryClient, wrapper } = setup();
    const refresh = vi.spyOn(queryClient, 'invalidateQueries');
    const { result } = renderHook(() => useAddJobFromPage(), { wrapper });
    const input = { url: 'https://x.example', title: 'T', text: 'x', jsonLd: [] };
    let got: unknown;
    await act(async () => {
      got = await result.current.mutateAsync(input);
    });
    expect(got).toEqual(done);
    expect(request).toHaveBeenCalledWith(ADD_JOB_FROM_PAGE, { input });
    expect(refresh).toHaveBeenCalledWith({ queryKey: queryKeys.jobs });
  });
});
