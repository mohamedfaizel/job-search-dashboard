import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { graphqlClient } from './client';
import {
  ADD_TO_APPLY_QUEUE,
  HIDE_JOB,
  REMOVE_FROM_APPLY_QUEUE,
  UNHIDE_JOB,
  UPDATE_JOB_STATUS,
} from './operations';
import { QUEUE_UNDO_MS, useQueueActions } from './queueActions';
import type { ApplyQueueItem } from './types';

const item: ApplyQueueItem = {
  jobId: 'job-1',
  title: 'Frontend Developer',
  company: 'Acme',
  url: null,
  ready: true,
  hasCover: true,
  addedAt: '2026-12-20T10:00:00Z',
  number: 1,
  postingStatus: 'active',
  applicationStatus: 'SAVED',
};

function setup() {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return renderHook(() => useQueueActions(), { wrapper });
}

/** Answers every request the way the API would, enough for these hooks. */
function fakeApi() {
  return vi.spyOn(graphqlClient, 'request').mockImplementation((query: unknown) => {
    if (query === UPDATE_JOB_STATUS)
      return Promise.resolve({ updateJobStatus: { id: 'job-1', applicationStatus: 'APPLIED' } });
    if (query === ADD_TO_APPLY_QUEUE) return Promise.resolve({ addToApplyQueue: [item] });
    if (query === REMOVE_FROM_APPLY_QUEUE) return Promise.resolve({ removeFromApplyQueue: [] });
    return Promise.resolve({});
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('Apply queue row actions', () => {
  it('marks a job Applied, and Undo puts back its status and its place in the queue', async () => {
    const request = fakeApi();
    const { result } = setup();

    act(() => {
      result.current.run('applied', item);
    });
    expect(result.current.last).toEqual({ action: 'applied', item });
    await act(() => result.current.undo());

    expect(result.current.last).toBeNull();
    expect(request).toHaveBeenNthCalledWith(1, UPDATE_JOB_STATUS, {
      id: 'job-1',
      status: 'APPLIED',
    });
    expect(request).toHaveBeenNthCalledWith(2, UPDATE_JOB_STATUS, { id: 'job-1', status: 'SAVED' });
    expect(request).toHaveBeenNthCalledWith(3, ADD_TO_APPLY_QUEUE, { jobIds: ['job-1'] });
    expect(request).toHaveBeenCalledTimes(3);
  });

  it('hides a job, and Undo shows it again and queues it', async () => {
    const request = fakeApi();
    const { result } = setup();

    act(() => {
      result.current.run('hidden', item);
    });
    await act(() => result.current.undo());

    expect(request.mock.calls.map((call) => call[0])).toEqual([
      HIDE_JOB,
      UNHIDE_JOB,
      ADD_TO_APPLY_QUEUE,
    ]);
  });

  it('takes a job out, and Undo only queues it again', async () => {
    const request = fakeApi();
    const { result } = setup();

    act(() => {
      result.current.run('removed', item);
    });
    await act(() => result.current.undo());
    // Nothing to undo twice.
    await act(() => result.current.undo());

    expect(request.mock.calls.map((call) => call[0])).toEqual([
      REMOVE_FROM_APPLY_QUEUE,
      ADD_TO_APPLY_QUEUE,
    ]);
  });

  it('drops the Undo bar after five seconds, or when you close it', () => {
    vi.useFakeTimers();
    fakeApi();
    const { result } = setup();

    act(() => {
      result.current.run('removed', item);
    });
    act(() => {
      vi.advanceTimersByTime(QUEUE_UNDO_MS - 1);
    });
    expect(result.current.last).not.toBeNull();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current.last).toBeNull();

    act(() => {
      result.current.run('hidden', item);
    });
    act(() => {
      result.current.dismiss();
    });
    expect(result.current.last).toBeNull();
  });

  it('shows a refused request as its error, and Undo still tries to put the job back', async () => {
    const request = vi
      .spyOn(graphqlClient, 'request')
      .mockRejectedValue(new Error('Server says no'));
    const { result } = setup();

    act(() => {
      result.current.run('removed', item);
    });
    await act(() => result.current.undo());

    await waitFor(() => {
      expect(result.current.error?.message).toBe('Server says no');
    });
    expect(request).toHaveBeenCalledWith(ADD_TO_APPLY_QUEUE, { jobIds: ['job-1'] });
  });
});
