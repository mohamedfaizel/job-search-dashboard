import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { graphqlClient } from './client';
import type { OutreachChannel, OutreachPurpose, OutreachStatus } from './people';
import { usePeopleChanged } from './people';

/**
 * Outreach (People Phase 2): saved messages to a person, their versions and follow-up status.
 * The app never sends anything: "Sent" is only your note of what you did.
 */

export type OutreachOrigin = 'TEMPLATE' | 'AI' | 'USER';
export type OutreachTone = 'SHORTER' | 'WARMER' | 'FORMAL';
export type OutreachAction = 'EDIT' | 'REGENERATE' | 'SET_FOLLOW_UP' | 'START_FOLLOW_UP' | 'UNDO';
export type OutreachEventType =
  | 'CREATED'
  | 'REVISED'
  | 'READY'
  | 'SENT'
  | 'FOLLOW_UP_SET'
  | 'FOLLOW_UP_DUE'
  | 'FOLLOW_UP_SENT'
  | 'REPLIED'
  | 'REPLY_HINT'
  | 'NO_RESPONSE_HINT'
  | 'NO_RESPONSE'
  | 'CANCELLED'
  | 'REOPENED'
  | 'UNDONE';

/** One saved version. Step 0 is the first message, 1 and 2 are follow-ups. */
export interface OutreachMessage {
  id: number;
  step: number;
  revision: number;
  subject: string;
  body: string;
  /** Where their details came from (GDPR Art. 14); always added to what you copy. */
  sourceLine: string;
  origin: OutreachOrigin;
  removed: string[];
  createdAt: string;
  sentAt: string | null;
}

export interface OutreachThread {
  id: number;
  contactId: number;
  jobId: string;
  purpose: OutreachPurpose;
  channel: OutreachChannel;
  status: OutreachStatus;
  language: string;
  relationNote: string | null;
  followUpAt: string | null;
  followUpCount: number;
  sentAt: string | null;
  repliedAt: string | null;
  createdAt: string;
  steps: { step: number; revisions: number; latest: OutreachMessage }[];
  /** Newest first. */
  events: { id: number; type: OutreachEventType; at: string; status: OutreachStatus | null }[];
  allowedStatuses: OutreachStatus[];
  allowedActions: OutreachAction[];
  /** An email from their address in your Gmail since you wrote; you confirm (D5). */
  replyHint: { receivedAt: string; subject: string } | null;
  /** No answer 14 days after your last message; you confirm "No response" (D3). */
  noResponseHint: boolean;
}

export interface StartOutreachInput {
  contactId: number;
  jobId: string;
  purpose: OutreachPurpose;
  channel: OutreachChannel;
  language?: string | undefined;
  relationNote?: string | undefined;
}

const MESSAGE_FIELDS = `id step revision subject body sourceLine origin removed createdAt sentAt`;
const THREAD_FIELDS = `
  id contactId jobId purpose channel status language relationNote followUpAt followUpCount
  sentAt repliedAt createdAt
  steps { step revisions latest { ${MESSAGE_FIELDS} } }
  events { id type at status }
  allowedStatuses allowedActions
  replyHint { receivedAt subject }
  noResponseHint
`;

export const OUTREACH_ENABLED = /* GraphQL */ `
  query OutreachEnabled {
    outreachEnabled
  }
`;
export const OUTREACH_THREAD = /* GraphQL */ `
  query OutreachThread($id: Int!) { outreachThread(id: $id) { ${THREAD_FIELDS} } }
`;
export const OUTREACH_REVISIONS = /* GraphQL */ `
  query OutreachRevisions($threadId: Int!, $step: Int!) {
    outreachRevisions(threadId: $threadId, step: $step) { ${MESSAGE_FIELDS} }
  }
`;
export const START_OUTREACH = /* GraphQL */ `
  mutation StartOutreach($input: StartOutreachInput!) {
    startOutreach(input: $input) { existing thread { ${THREAD_FIELDS} } }
  }
`;
export const SAVE_OUTREACH_REVISION = /* GraphQL */ `
  mutation SaveOutreachRevision($input: SaveOutreachRevisionInput!) {
    saveOutreachRevision(input: $input) { ${MESSAGE_FIELDS} }
  }
`;
export const REGENERATE_OUTREACH = /* GraphQL */ `
  mutation RegenerateOutreachDraft($threadId: Int!, $step: Int!) {
    regenerateOutreachDraft(threadId: $threadId, step: $step) { ${MESSAGE_FIELDS} }
  }
`;
export const IMPROVE_OUTREACH = /* GraphQL */ `
  mutation ImproveOutreachRevision($input: ImproveOutreachInput!) {
    improveOutreachRevision(input: $input) { removed aiLeftToday revision { ${MESSAGE_FIELDS} } }
  }
`;
export const START_FOLLOW_UP = /* GraphQL */ `
  mutation StartFollowUpDraft($threadId: Int!) {
    startFollowUpDraft(threadId: $threadId) { ${MESSAGE_FIELDS} }
  }
`;
export const SET_OUTREACH_STATUS = /* GraphQL */ `
  mutation SetOutreachStatus($input: SetOutreachStatusInput!) {
    setOutreachStatus(input: $input) { ${THREAD_FIELDS} }
  }
`;
export const SET_OUTREACH_FOLLOW_UP = /* GraphQL */ `
  mutation SetOutreachFollowUp($input: SetOutreachFollowUpInput!) {
    setOutreachFollowUp(input: $input) { ${THREAD_FIELDS} }
  }
`;
export const UNDO_OUTREACH = /* GraphQL */ `
  mutation UndoOutreachStatus($threadId: Int!) {
    undoOutreachStatus(threadId: $threadId) { ${THREAD_FIELDS} }
  }
`;
export const DELETE_OUTREACH = /* GraphQL */ `
  mutation DeleteOutreachThread($threadId: Int!) {
    deleteOutreachThread(threadId: $threadId)
  }
`;

export const outreachKeys = {
  enabled: ['outreach', 'enabled'] as const,
  thread: (id: number) => ['outreach', 'thread', id] as const,
  revisions: (id: number, step: number) => ['outreach', 'revisions', id, step] as const,
};

/** True when Outreach is on for you (its own switch, admins first, D1). */
export function useOutreachEnabled(enabled = true) {
  return useQuery({
    queryKey: outreachKeys.enabled,
    queryFn: async () =>
      (await graphqlClient.request<{ outreachEnabled: boolean }>(OUTREACH_ENABLED)).outreachEnabled,
    staleTime: 5 * 60_000,
    enabled,
  });
}

/** One saved message with its versions, history and what you may do next. */
export function useOutreachThread(id: number | null) {
  return useQuery({
    queryKey: outreachKeys.thread(id ?? 0),
    queryFn: async () =>
      (await graphqlClient.request<{ outreachThread: OutreachThread }>(OUTREACH_THREAD, { id }))
        .outreachThread,
    enabled: id !== null,
  });
}

/** All saved versions of one step, newest first (at most 20). */
export function useOutreachRevisions(threadId: number, step: number, enabled = true) {
  return useQuery({
    queryKey: outreachKeys.revisions(threadId, step),
    queryFn: async () =>
      (
        await graphqlClient.request<{ outreachRevisions: OutreachMessage[] }>(OUTREACH_REVISIONS, {
          threadId,
          step,
        })
      ).outreachRevisions,
    enabled,
  });
}

/**
 * After a change: this thread (and its versions) is read again, and the People tab too, so the
 * status chip on the card follows. A mutation that returns the thread saves it at once.
 */
function useThreadChanged() {
  const queryClient = useQueryClient();
  const peopleChanged = usePeopleChanged();
  return (threadId: number, thread?: OutreachThread) => {
    if (thread) queryClient.setQueryData(outreachKeys.thread(threadId), thread);
    void queryClient.invalidateQueries({ queryKey: ['outreach', 'thread', threadId] });
    void queryClient.invalidateQueries({ queryKey: ['outreach', 'revisions', threadId] });
    void peopleChanged();
  };
}

/** Starts a message, or opens the one that already exists for this person, job and kind. */
export function useStartOutreach() {
  const changed = useThreadChanged();
  return useMutation({
    mutationFn: async (input: StartOutreachInput) =>
      (
        await graphqlClient.request<{
          startOutreach: { existing: boolean; thread: OutreachThread };
        }>(START_OUTREACH, { input })
      ).startOutreach,
    onSuccess: (res) => {
      changed(res.thread.id, res.thread);
    },
  });
}

/** Saves your text as a new version of one step. */
export function useSaveOutreachRevision(threadId: number) {
  const changed = useThreadChanged();
  return useMutation({
    mutationFn: async (input: { step: number; subject: string; body: string }) =>
      (
        await graphqlClient.request<{ saveOutreachRevision: OutreachMessage }>(
          SAVE_OUTREACH_REVISION,
          { input: { ...input, threadId } },
        )
      ).saveOutreachRevision,
    onSuccess: () => {
      changed(threadId);
    },
  });
}

/** A fresh template version of one step. */
export function useRegenerateOutreach(threadId: number) {
  const changed = useThreadChanged();
  return useMutation({
    mutationFn: async (step: number) =>
      (
        await graphqlClient.request<{ regenerateOutreachDraft: OutreachMessage }>(
          REGENERATE_OUTREACH,
          { threadId, step },
        )
      ).regenerateOutreachDraft,
    onSuccess: () => {
      changed(threadId);
    },
  });
}

/** "Improve with my AI key", with an optional tone. The contact's name never goes to the AI. */
export function useImproveOutreach(threadId: number) {
  const changed = useThreadChanged();
  return useMutation({
    mutationFn: async (input: { step: number; tone?: OutreachTone | undefined }) =>
      (
        await graphqlClient.request<{
          improveOutreachRevision: {
            removed: string[];
            aiLeftToday: number;
            revision: OutreachMessage;
          };
        }>(IMPROVE_OUTREACH, { input: { ...input, threadId } })
      ).improveOutreachRevision,
    onSuccess: () => {
      changed(threadId);
    },
  });
}

/** The draft of the next follow-up (1 or 2). Opening it again gives the same draft. */
export function useStartFollowUp(threadId: number) {
  const changed = useThreadChanged();
  return useMutation({
    mutationFn: async () =>
      (
        await graphqlClient.request<{ startFollowUpDraft: OutreachMessage }>(START_FOLLOW_UP, {
          threadId,
        })
      ).startFollowUpDraft,
    onSuccess: () => {
      changed(threadId);
    },
  });
}

/** Ready, I sent it, Follow-up sent, Replied, No response, Cancelled or back to Drafted. */
export function useSetOutreachStatus(threadId: number) {
  const changed = useThreadChanged();
  return useMutation({
    mutationFn: async (input: {
      status: OutreachStatus;
      at?: string | undefined;
      messageId?: number | undefined;
    }) =>
      (
        await graphqlClient.request<{ setOutreachStatus: OutreachThread }>(SET_OUTREACH_STATUS, {
          input: { ...input, threadId },
        })
      ).setOutreachStatus,
    onSuccess: (thread) => {
      changed(threadId, thread);
    },
  });
}

/** Sets the reminder date (1 to 60 days ahead), or clears it with null. */
export function useSetOutreachFollowUp(threadId: number) {
  const changed = useThreadChanged();
  return useMutation({
    mutationFn: async (followUpAt: string | null) =>
      (
        await graphqlClient.request<{ setOutreachFollowUp: OutreachThread }>(
          SET_OUTREACH_FOLLOW_UP,
          { input: { threadId, followUpAt } },
        )
      ).setOutreachFollowUp,
    onSuccess: (thread) => {
      changed(threadId, thread);
    },
  });
}

/** Undoes your last change of this thread (once). */
export function useUndoOutreach(threadId: number) {
  const changed = useThreadChanged();
  return useMutation({
    mutationFn: async () =>
      (
        await graphqlClient.request<{ undoOutreachStatus: OutreachThread }>(UNDO_OUTREACH, {
          threadId,
        })
      ).undoOutreachStatus,
    onSuccess: (thread) => {
      changed(threadId, thread);
    },
  });
}

/** Deletes the message with all its versions and history. */
export function useDeleteOutreach() {
  const queryClient = useQueryClient();
  const peopleChanged = usePeopleChanged();
  return useMutation({
    mutationFn: async (threadId: number) =>
      graphqlClient.request<unknown>(DELETE_OUTREACH, { threadId }),
    onSuccess: (_, threadId) => {
      queryClient.removeQueries({ queryKey: ['outreach', 'thread', threadId] });
      void peopleChanged();
    },
  });
}
