import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { graphqlClient } from './client';
import { GMAIL_CONNECT_URL, gmailStatusKey } from './gmail';
import { usePeopleChanged } from './people';

/**
 * Gmail sending (design v4, G1-G3). You allow sending per address in Settings › Email, check a
 * message and press Send. The server sends that exact version once; when the result is unknown
 * it asks you instead of sending again.
 */

export type GmailSendStatus = 'QUEUED' | 'SENDING' | 'SENT' | 'UNKNOWN' | 'FAILED';

/** One approved send of one message version. Never holds the mail text. */
export interface OutreachSendAttempt {
  id: number;
  threadId: number;
  messageId: number;
  accountId: number;
  toAddress: string;
  status: GmailSendStatus;
  /** Why it failed, as an error code. */
  errorCode: string | null;
  tries: number;
  approvedAt: string;
  sentAt: string | null;
}

/** Can you send now (every switch on for you), and how many mails today. */
export interface GmailSending {
  enabled: boolean;
  leftToday: number;
  dailyLimit: number;
}

/** Admin › People: Gmail sending in numbers, never who got a mail or what it said. */
export interface AdminGmailSending {
  usersAllowed: number;
  sentToday: number;
  unknown: number;
}

/** Where "Allow sending" sends the browser: this API, then Google (gmail.send only). */
export const GMAIL_SEND_CONNECT_URL = GMAIL_CONNECT_URL.replace(/\/connect$/, '/send/connect');

const ATTEMPT_FIELDS = `id threadId messageId accountId toAddress status errorCode tries approvedAt sentAt`;
export const GMAIL_SENDING = /* GraphQL */ `
  query GmailSending {
    gmailSending {
      enabled
      leftToday
      dailyLimit
    }
  }
`;
export const OUTREACH_SEND_ATTEMPTS = /* GraphQL */ `
  query OutreachSendAttempts($threadId: Int!) {
    outreachSendAttempts(threadId: $threadId) { ${ATTEMPT_FIELDS} }
  }
`;
export const APPROVE_OUTREACH_SEND = /* GraphQL */ `
  mutation ApproveOutreachSend($input: ApproveSendInput!) {
    approveOutreachSend(input: $input) { ${ATTEMPT_FIELDS} }
  }
`;
export const RESOLVE_OUTREACH_SEND = /* GraphQL */ `
  mutation ResolveOutreachSend($input: ResolveSendInput!) {
    resolveOutreachSend(input: $input) { ${ATTEMPT_FIELDS} }
  }
`;
export const STOP_GMAIL_SENDING = /* GraphQL */ `
  mutation StopGmailSending($id: Int!) {
    stopGmailSending(id: $id)
  }
`;
export const ADMIN_GMAIL_SENDING = /* GraphQL */ `
  query AdminGmailSending {
    adminGmailSending {
      usersAllowed
      sentToday
      unknown
    }
  }
`;

export const gmailSendKeys = {
  sending: ['gmailSend', 'sending'] as const,
  attempts: (threadId: number) => ['gmailSend', 'attempts', threadId] as const,
  admin: ['gmailSend', 'admin'] as const,
};

/** While a send is waiting or running, its status is read again this often. */
export const SEND_POLL_MS = 3000;

/** True while a send in this list can still change by itself. */
export function sendStillMoving(attempts: readonly OutreachSendAttempt[] | undefined): boolean {
  return (attempts ?? []).some((a) => a.status === 'QUEUED' || a.status === 'SENDING');
}

/** Gmail sending on for you, and today's count. */
export function useGmailSending(enabled = true) {
  return useQuery({
    queryKey: gmailSendKeys.sending,
    queryFn: async () =>
      (await graphqlClient.request<{ gmailSending: GmailSending }>(GMAIL_SENDING)).gmailSending,
    enabled,
  });
}

/** The Gmail sends of one thread, newest first; read again while one is still moving. */
export function useOutreachSendAttempts(threadId: number, enabled = true) {
  return useQuery({
    queryKey: gmailSendKeys.attempts(threadId),
    queryFn: async () =>
      (
        await graphqlClient.request<{ outreachSendAttempts: OutreachSendAttempt[] }>(
          OUTREACH_SEND_ATTEMPTS,
          { threadId },
        )
      ).outreachSendAttempts,
    enabled,
    refetchInterval: (query) => (sendStillMoving(query.state.data) ? SEND_POLL_MS : false),
  });
}

/** After a send changes: its thread, today's count and the People tab are read again. */
function useSendChanged(threadId: number) {
  const queryClient = useQueryClient();
  const peopleChanged = usePeopleChanged();
  return async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: gmailSendKeys.attempts(threadId) }),
      queryClient.invalidateQueries({ queryKey: gmailSendKeys.sending }),
      queryClient.invalidateQueries({ queryKey: ['outreach', 'thread', threadId] }),
    ]);
    await peopleChanged();
  };
}

/** ✓ Send: you checked this exact version; the server sends it once. */
export function useApproveOutreachSend(threadId: number) {
  const changed = useSendChanged(threadId);
  return useMutation({
    mutationFn: async (input: { messageId: number; accountId: number }) =>
      (
        await graphqlClient.request<{ approveOutreachSend: OutreachSendAttempt }>(
          APPROVE_OUTREACH_SEND,
          { input },
        )
      ).approveOutreachSend,
    onSuccess: changed,
  });
}

/** An unknown result: "It was sent" or "Send again" (your choice, never by itself). */
export function useResolveOutreachSend(threadId: number) {
  const changed = useSendChanged(threadId);
  return useMutation({
    mutationFn: async (input: { attemptId: number; action: 'WAS_SENT' | 'SEND_AGAIN' }) =>
      (
        await graphqlClient.request<{ resolveOutreachSend: OutreachSendAttempt }>(
          RESOLVE_OUTREACH_SEND,
          { input },
        )
      ).resolveOutreachSend,
    onSuccess: changed,
  });
}

/** Stops sending from one address at once; reading stays connected. */
export function useStopGmailSending() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (accountId: number) => {
      await graphqlClient.request(STOP_GMAIL_SENDING, { id: accountId });
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: gmailStatusKey }),
        queryClient.invalidateQueries({ queryKey: gmailSendKeys.sending }),
      ]);
    },
  });
}

/** Admin › People: counts of Gmail sending. */
export function useAdminGmailSending(enabled = true) {
  return useQuery({
    queryKey: gmailSendKeys.admin,
    queryFn: async () =>
      (await graphqlClient.request<{ adminGmailSending: AdminGmailSending }>(ADMIN_GMAIL_SENDING))
        .adminGmailSending,
    enabled,
  });
}
