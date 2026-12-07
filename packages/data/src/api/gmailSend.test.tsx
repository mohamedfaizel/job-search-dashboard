import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { graphqlClient } from './client';
import type { OutreachSendAttempt } from './gmailSend';
import {
  ADMIN_GMAIL_SENDING,
  APPROVE_OUTREACH_SEND,
  GMAIL_SEND_CONNECT_URL,
  GMAIL_SENDING,
  OUTREACH_SEND_ATTEMPTS,
  RESOLVE_OUTREACH_SEND,
  STOP_GMAIL_SENDING,
  gmailSendKeys,
  sendStillMoving,
  useAdminGmailSending,
  useApproveOutreachSend,
  useGmailSending,
  useOutreachSendAttempts,
  useResolveOutreachSend,
  useStopGmailSending,
} from './gmailSend';

const attempt = (status: OutreachSendAttempt['status']): OutreachSendAttempt => ({
  id: 1,
  threadId: 7,
  messageId: 3,
  accountId: 2,
  toAddress: 'j.doe@example.de',
  status,
  errorCode: null,
  tries: 1,
  approvedAt: '2026-12-07T10:00:00Z',
  sentAt: null,
});

function setup() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { queryClient, wrapper };
}

describe('Gmail sending hooks', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('points Allow sending at the send-only sign-in', () => {
    expect(GMAIL_SEND_CONNECT_URL).toMatch(/\/gmail\/send\/connect$/);
  });

  it('knows when a send can still change by itself', () => {
    expect(sendStillMoving(undefined)).toBe(false);
    expect(sendStillMoving([attempt('SENT'), attempt('UNKNOWN')])).toBe(false);
    expect(sendStillMoving([attempt('SENT'), attempt('QUEUED')])).toBe(true);
    expect(sendStillMoving([attempt('SENDING')])).toBe(true);
  });

  it('reads today and the attempts, only when asked to', async () => {
    const request = vi
      .spyOn(graphqlClient, 'request')
      .mockImplementation((query: unknown) =>
        Promise.resolve(
          query === GMAIL_SENDING
            ? { gmailSending: { enabled: true, leftToday: 17, dailyLimit: 20 } }
            : query === ADMIN_GMAIL_SENDING
              ? { adminGmailSending: { usersAllowed: 2, sentToday: 5, unknown: 1 } }
              : { outreachSendAttempts: [attempt('SENT')] },
        ),
      );
    const { wrapper } = setup();
    renderHook(() => useGmailSending(false), { wrapper });
    renderHook(() => useOutreachSendAttempts(7, false), { wrapper });
    renderHook(() => useAdminGmailSending(false), { wrapper });
    expect(request).not.toHaveBeenCalled();

    const sending = renderHook(() => useGmailSending(), { wrapper });
    const attempts = renderHook(() => useOutreachSendAttempts(7), { wrapper });
    const admin = renderHook(() => useAdminGmailSending(), { wrapper });
    await waitFor(() => {
      expect(sending.result.current.data?.leftToday).toBe(17);
      expect(attempts.result.current.data).toEqual([attempt('SENT')]);
      expect(admin.result.current.data?.sentToday).toBe(5);
    });
    expect(request).toHaveBeenCalledWith(OUTREACH_SEND_ATTEMPTS, { threadId: 7 });
  });

  it('approves and resolves, then reads the thread and today again', async () => {
    const request = vi
      .spyOn(graphqlClient, 'request')
      .mockImplementation((query: unknown) =>
        Promise.resolve(
          query === APPROVE_OUTREACH_SEND
            ? { approveOutreachSend: attempt('QUEUED') }
            : { resolveOutreachSend: attempt('SENT') },
        ),
      );
    const { queryClient, wrapper } = setup();
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    const approve = renderHook(() => useApproveOutreachSend(7), { wrapper });
    await act(async () => {
      await approve.result.current.mutateAsync({ messageId: 3, accountId: 2 });
    });
    expect(request).toHaveBeenCalledWith(APPROVE_OUTREACH_SEND, {
      input: { messageId: 3, accountId: 2 },
    });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: gmailSendKeys.attempts(7) });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: gmailSendKeys.sending });

    const resolve = renderHook(() => useResolveOutreachSend(7), { wrapper });
    await act(async () => {
      await resolve.result.current.mutateAsync({ attemptId: 1, action: 'WAS_SENT' });
    });
    expect(request).toHaveBeenCalledWith(RESOLVE_OUTREACH_SEND, {
      input: { attemptId: 1, action: 'WAS_SENT' },
    });
  });

  it('stops sending on one address', async () => {
    const request = vi.spyOn(graphqlClient, 'request').mockResolvedValue({});
    const { queryClient, wrapper } = setup();
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    const stop = renderHook(() => useStopGmailSending(), { wrapper });
    await act(async () => {
      await stop.result.current.mutateAsync(2);
    });
    expect(request).toHaveBeenCalledWith(STOP_GMAIL_SENDING, { id: 2 });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: gmailSendKeys.sending });
  });
});
