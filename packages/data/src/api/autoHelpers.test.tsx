import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  GMAIL_DRAFTS_CONNECT_URL,
  offerNoteKey,
  searchTipsKey,
  useAnswerSearchTip,
  useOfferNote,
  useRewriteOfferNotes,
  useSearchTips,
  useSetAutoNoReply,
  useSetOfferAmount,
  useStopGmailDrafts,
  useUndoNoReply,
} from './autoHelpers';
import { graphqlClient } from './client';
import { gmailStatusKey, useGoogleConnectUrl } from './gmail';
import { notificationsKey } from './notifications';
import { profileKey } from './profile';
import type { OfferNote } from './types';

const note: OfferNote = {
  jobId: 'j1',
  notes: '## Your numbers',
  aiWritten: false,
  offerAmount: 55000,
  place: 'BELOW_MIDDLE',
  writtenAt: '2026-12-13T10:00:00Z',
};

function setup() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { queryClient, wrapper };
}

describe('automation hooks', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('points Allow drafts at the drafts-only sign-in', () => {
    expect(GMAIL_DRAFTS_CONNECT_URL).toMatch(/\/gmail\/drafts\/connect$/);
  });

  it('asks the phone sign-in for drafts', async () => {
    const request = vi.spyOn(graphqlClient, 'request').mockResolvedValue({ googleConnectUrl: 'u' });
    const { wrapper } = setup();
    const { result } = renderHook(() => useGoogleConnectUrl(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync('drafts');
    });
    expect(request).toHaveBeenCalledWith(expect.any(String), { calendar: false, drafts: true });
  });

  it('switches No reply and refreshes the profile', async () => {
    const request = vi.spyOn(graphqlClient, 'request').mockResolvedValue({ setAutoNoReply: false });
    const { queryClient, wrapper } = setup();
    const refresh = vi.spyOn(queryClient, 'invalidateQueries');
    const { result } = renderHook(() => useSetAutoNoReply(), { wrapper });
    await act(async () => {
      expect(await result.current.mutateAsync(false)).toBe(false);
    });
    expect(request).toHaveBeenCalledWith(expect.stringContaining('setAutoNoReply'), { on: false });
    expect(refresh).toHaveBeenCalledWith({ queryKey: profileKey });
  });

  it('Undo refreshes the bell and the jobs', async () => {
    vi.spyOn(graphqlClient, 'request').mockResolvedValue({ undoNoReply: true });
    const { queryClient, wrapper } = setup();
    const refresh = vi.spyOn(queryClient, 'invalidateQueries');
    const { result } = renderHook(() => useUndoNoReply(), { wrapper });
    await act(async () => {
      expect(await result.current.mutateAsync(4)).toBe(true);
    });
    expect(refresh).toHaveBeenCalledWith({ queryKey: notificationsKey });
    expect(refresh).toHaveBeenCalledWith({ queryKey: ['jobs'] });
  });

  it('stops drafts and refreshes Gmail', async () => {
    const request = vi.spyOn(graphqlClient, 'request').mockResolvedValue({ stopGmailDrafts: true });
    const { queryClient, wrapper } = setup();
    const refresh = vi.spyOn(queryClient, 'invalidateQueries');
    const { result } = renderHook(() => useStopGmailDrafts(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync(3);
    });
    expect(request).toHaveBeenCalledWith(expect.stringContaining('stopGmailDrafts'), { id: 3 });
    expect(refresh).toHaveBeenCalledWith({ queryKey: gmailStatusKey });
  });

  it('reads tips and answers one', async () => {
    const tips = [{ kind: 'TITLE_WORD', value: 'senior', hidden: 6, total: 7 }];
    const request = vi
      .spyOn(graphqlClient, 'request')
      .mockImplementation((query: unknown) =>
        Promise.resolve(
          String(query).includes('answerSearchTip')
            ? { answerSearchTip: true }
            : { searchTips: tips },
        ),
      );
    const { queryClient, wrapper } = setup();
    const { result } = renderHook(() => useSearchTips(), { wrapper });
    await waitFor(() => {
      expect(result.current.data).toEqual(tips);
    });

    const refresh = vi.spyOn(queryClient, 'invalidateQueries');
    const answer = renderHook(() => useAnswerSearchTip(), { wrapper });
    await act(async () => {
      await answer.result.current.mutateAsync({
        kind: 'TITLE_WORD',
        value: 'senior',
        accept: true,
      });
    });
    expect(request).toHaveBeenCalledWith(expect.stringContaining('answerSearchTip'), {
      input: { kind: 'TITLE_WORD', value: 'senior', accept: true },
    });
    expect(refresh).toHaveBeenCalledWith({ queryKey: searchTipsKey });
    expect(refresh).toHaveBeenCalledWith({ queryKey: profileKey });
  });

  it('reads the offer note, sets the amount and writes again', async () => {
    vi.spyOn(graphqlClient, 'request').mockImplementation((query: unknown) => {
      const q = String(query);
      if (q.includes('setOfferAmount'))
        return Promise.resolve({ setOfferAmount: { ...note, offerAmount: 60000 } });
      if (q.includes('rewriteOfferNotes'))
        return Promise.resolve({ rewriteOfferNotes: { ...note, aiWritten: true } });
      return Promise.resolve({ offerNote: note });
    });
    const { queryClient, wrapper } = setup();
    const read = renderHook(() => useOfferNote('j1'), { wrapper });
    await waitFor(() => {
      expect(read.result.current.data).toEqual(note);
    });

    const amount = renderHook(() => useSetOfferAmount('j1'), { wrapper });
    await act(async () => {
      await amount.result.current.mutateAsync(60000);
    });
    expect(queryClient.getQueryData<OfferNote>(offerNoteKey('j1'))?.offerAmount).toBe(60000);

    const again = renderHook(() => useRewriteOfferNotes('j1'), { wrapper });
    await act(async () => {
      await again.result.current.mutateAsync();
    });
    expect(queryClient.getQueryData<OfferNote>(offerNoteKey('j1'))?.aiWritten).toBe(true);
  });

  it('looks again while the notes are not written yet, and not when off', async () => {
    const request = vi.spyOn(graphqlClient, 'request').mockResolvedValue({ offerNote: null });
    const { queryClient, wrapper } = setup();
    renderHook(() => useOfferNote('j2', { enabled: false }), { wrapper });
    expect(request).not.toHaveBeenCalled();
    const { result } = renderHook(() => useOfferNote('j2'), { wrapper });
    await waitFor(() => {
      expect(result.current.data).toBeNull();
    });
    const query = queryClient.getQueryCache().find({ queryKey: offerNoteKey('j2') })!;
    const interval = query.observers[0]!.options.refetchInterval as (q: typeof query) => unknown;
    expect(interval(query)).toBe(5000);
    queryClient.setQueryData(offerNoteKey('j2'), note);
    expect(interval(query)).toBe(false);
  });
});
