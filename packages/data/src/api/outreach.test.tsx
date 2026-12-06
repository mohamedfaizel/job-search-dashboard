import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { graphqlClient } from './client';
import type { OutreachMessage, OutreachThread } from './outreach';
import {
  outreachKeys,
  useDeleteOutreach,
  useImproveOutreach,
  useOutreachEnabled,
  useOutreachRevisions,
  useOutreachThread,
  useRegenerateOutreach,
  useSaveOutreachRevision,
  useSetOutreachFollowUp,
  useSetOutreachStatus,
  useStartFollowUp,
  useStartOutreach,
  useUndoOutreach,
} from './outreach';
import { peopleKeys } from './people';

const message: OutreachMessage = {
  id: 100,
  step: 0,
  revision: 1,
  subject: 'Hello',
  body: 'Hello there',
  sourceLine: 'Where I found your details',
  origin: 'TEMPLATE',
  removed: [],
  createdAt: '2026-12-01T10:00:00.000Z',
  sentAt: null,
};

const thread: OutreachThread = {
  id: 7,
  contactId: 1,
  jobId: 'job-1',
  purpose: 'HIRING_MANAGER_INTRO',
  channel: 'EMAIL',
  status: 'DRAFTED',
  language: 'en',
  relationNote: null,
  followUpAt: null,
  followUpCount: 0,
  sentAt: null,
  repliedAt: null,
  createdAt: '2026-12-01T10:00:00.000Z',
  steps: [{ step: 0, revisions: 1, latest: message }],
  events: [],
  allowedStatuses: ['READY', 'SENT', 'CANCELLED'],
  allowedActions: ['EDIT', 'REGENERATE'],
  replyHint: null,
  noResponseHint: false,
};

function setup() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(peopleKeys.job('job-1'), { contacts: [] });
  queryClient.setQueryData(outreachKeys.revisions(7, 0), [message]);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { queryClient, wrapper };
}

const stale = (queryClient: QueryClient, key: readonly unknown[]) =>
  queryClient.getQueryState(key)?.isInvalidated;

describe('Outreach hooks', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reads the switch, a thread and its versions', async () => {
    const request = vi
      .spyOn(graphqlClient, 'request')
      .mockImplementation((query: unknown) =>
        Promise.resolve(
          String(query).includes('OutreachEnabled')
            ? { outreachEnabled: true }
            : String(query).includes('OutreachRevisions')
              ? { outreachRevisions: [message] }
              : { outreachThread: thread },
        ),
      );
    const { wrapper } = setup();
    const on = renderHook(() => useOutreachEnabled(), { wrapper });
    const one = renderHook(() => useOutreachThread(7), { wrapper });
    const none = renderHook(() => useOutreachThread(null), { wrapper });
    const versions = renderHook(() => useOutreachRevisions(7, 1), { wrapper });
    await waitFor(() => {
      expect(on.result.current.data).toBe(true);
      expect(one.result.current.data).toEqual(thread);
      expect(versions.result.current.data).toEqual([message]);
    });
    expect(none.result.current.fetchStatus).toBe('idle');
    expect(request).toHaveBeenCalledWith(expect.stringContaining('OutreachRevisions'), {
      threadId: 7,
      step: 1,
    });
  });

  it('starts a thread and keeps it, and marks the People tab old', async () => {
    const request = vi
      .spyOn(graphqlClient, 'request')
      .mockResolvedValue({ startOutreach: { existing: false, thread } });
    const { queryClient, wrapper } = setup();
    const { result } = renderHook(() => useStartOutreach(), { wrapper });
    const input = {
      jobId: 'job-1',
      contactId: 1,
      purpose: 'HIRING_MANAGER_INTRO' as const,
      channel: 'EMAIL' as const,
    };
    await result.current.mutateAsync(input);
    expect(request).toHaveBeenCalledWith(expect.stringContaining('StartOutreach'), { input });
    expect(queryClient.getQueryData(outreachKeys.thread(7))).toEqual(thread);
    await waitFor(() => {
      expect(stale(queryClient, peopleKeys.job('job-1'))).toBe(true);
    });
  });

  it('sends each change with the thread id and reads the versions again', async () => {
    const request = vi.spyOn(graphqlClient, 'request').mockImplementation((query: unknown) => {
      const q = String(query);
      if (q.includes('SaveOutreachRevision'))
        return Promise.resolve({ saveOutreachRevision: message });
      if (q.includes('RegenerateOutreachDraft'))
        return Promise.resolve({ regenerateOutreachDraft: message });
      if (q.includes('ImproveOutreachRevision'))
        return Promise.resolve({
          improveOutreachRevision: { removed: [], aiLeftToday: 3, revision: message },
        });
      if (q.includes('StartFollowUpDraft')) return Promise.resolve({ startFollowUpDraft: message });
      if (q.includes('SetOutreachStatus')) return Promise.resolve({ setOutreachStatus: thread });
      if (q.includes('SetOutreachFollowUp'))
        return Promise.resolve({ setOutreachFollowUp: thread });
      return Promise.resolve({ undoOutreachStatus: thread });
    });
    const { queryClient, wrapper } = setup();
    const hooks = renderHook(
      () => ({
        save: useSaveOutreachRevision(7),
        regenerate: useRegenerateOutreach(7),
        improve: useImproveOutreach(7),
        followUp: useStartFollowUp(7),
        status: useSetOutreachStatus(7),
        date: useSetOutreachFollowUp(7),
        undo: useUndoOutreach(7),
      }),
      { wrapper },
    ).result;

    await hooks.current.save.mutateAsync({ step: 0, subject: 'S', body: 'B' });
    expect(request).toHaveBeenLastCalledWith(expect.stringContaining('SaveOutreachRevision'), {
      input: { step: 0, subject: 'S', body: 'B', threadId: 7 },
    });
    await waitFor(() => {
      expect(stale(queryClient, outreachKeys.revisions(7, 0))).toBe(true);
    });
    await hooks.current.regenerate.mutateAsync(0);
    expect(request).toHaveBeenLastCalledWith(expect.anything(), { threadId: 7, step: 0 });
    await expect(
      hooks.current.improve.mutateAsync({ step: 0, tone: 'WARMER' }),
    ).resolves.toMatchObject({ aiLeftToday: 3 });
    expect(request).toHaveBeenLastCalledWith(expect.anything(), {
      input: { step: 0, tone: 'WARMER', threadId: 7 },
    });
    await hooks.current.followUp.mutateAsync();
    expect(request).toHaveBeenLastCalledWith(expect.anything(), { threadId: 7 });
    await hooks.current.status.mutateAsync({ status: 'SENT' });
    expect(request).toHaveBeenLastCalledWith(expect.anything(), {
      input: { status: 'SENT', threadId: 7 },
    });
    await hooks.current.date.mutateAsync(null);
    expect(request).toHaveBeenLastCalledWith(expect.anything(), {
      input: { threadId: 7, followUpAt: null },
    });
    await hooks.current.undo.mutateAsync();
    expect(request).toHaveBeenLastCalledWith(expect.stringContaining('UndoOutreachStatus'), {
      threadId: 7,
    });
    expect(queryClient.getQueryData(outreachKeys.thread(7))).toEqual(thread);
  });

  it('deletes a thread and forgets it', async () => {
    vi.spyOn(graphqlClient, 'request').mockResolvedValue({ deleteOutreachThread: true });
    const { queryClient, wrapper } = setup();
    queryClient.setQueryData(outreachKeys.thread(7), thread);
    const { result } = renderHook(() => useDeleteOutreach(), { wrapper });
    await result.current.mutateAsync(7);
    expect(queryClient.getQueryData(outreachKeys.thread(7))).toBeUndefined();
  });
});
