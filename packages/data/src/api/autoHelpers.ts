import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { graphqlClient } from './client';
import { gmailStatusKey, GMAIL_CONNECT_URL } from './gmail';
import { notificationsKey } from './notifications';
import {
  ANSWER_SEARCH_TIP,
  OFFER_NOTE,
  REWRITE_OFFER_NOTES,
  SEARCH_TIPS,
  SET_AUTO_NO_REPLY,
  SET_OFFER_AMOUNT,
  STOP_GMAIL_DRAFTS,
  UNDO_NO_REPLY,
} from './operations';
import { profileKey } from './profile';
import type { OfferNote, SearchTip } from './types';

/** Where "Allow drafts" sends the browser: Google asks for follow-up drafts (gmail.compose). */
export const GMAIL_DRAFTS_CONNECT_URL = GMAIL_CONNECT_URL.replace(/\/connect$/, '/drafts/connect');

export const searchTipsKey = ['searchTips'] as const;
export const offerNoteKey = (jobId: string) => ['offerNote', jobId] as const;

/** Settings: Applied jobs with no news for 30 days move to No reply by themselves (on) or not. */
export function useSetAutoNoReply() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (on: boolean) =>
      (await graphqlClient.request<{ setAutoNoReply: boolean }>(SET_AUTO_NO_REPLY, { on }))
        .setAutoNoReply,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: profileKey }),
  });
}

/** Undo in the bell: the jobs moved to No reply go back to Applied. */
export function useUndoNoReply() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (notificationId: number) =>
      (await graphqlClient.request<{ undoNoReply: boolean }>(UNDO_NO_REPLY, { notificationId }))
        .undoNoReply,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: notificationsKey }),
        queryClient.invalidateQueries({ queryKey: ['jobs'] }),
      ]);
    },
  });
}

/** Stops follow-up drafts in one address at once; reading stays connected. */
export function useStopGmailDrafts() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (accountId: number) => {
      await graphqlClient.request(STOP_GMAIL_DRAFTS, { id: accountId });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: gmailStatusKey }),
  });
}

/** Search tuner: changes to your searches, learnt from the jobs you hid. */
export function useSearchTips() {
  return useQuery({
    queryKey: searchTipsKey,
    queryFn: async () =>
      (await graphqlClient.request<{ searchTips: SearchTip[] }>(SEARCH_TIPS)).searchTips,
  });
}

/** ✓ adds the rule (Jobs I never want and every saved search); ✕ means don't ask again. */
export function useAnswerSearchTip() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { kind: SearchTip['kind']; value: string; accept: boolean }) =>
      (await graphqlClient.request<{ answerSearchTip: boolean }>(ANSWER_SEARCH_TIP, { input }))
        .answerSearchTip,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: searchTipsKey }),
        queryClient.invalidateQueries({ queryKey: ['savedSearches'] }),
        queryClient.invalidateQueries({ queryKey: ['gmail', 'skipRules'] }),
        queryClient.invalidateQueries({ queryKey: profileKey }),
      ]);
    },
  });
}

/** Offer helper: the notes for one job, or null until they are written. */
export function useOfferNote(jobId: string, { enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    enabled,
    queryKey: offerNoteKey(jobId),
    queryFn: async () =>
      (await graphqlClient.request<{ offerNote: OfferNote | null }>(OFFER_NOTE, { jobId }))
        .offerNote,
    // Written in the background right after the move to Offer: look again until they are there.
    refetchInterval: (query) => (query.state.data === null ? 5_000 : false),
  });
}

/** Saves the yearly amount they offered (null clears it). */
export function useSetOfferAmount(jobId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (amount: number | null) =>
      (
        await graphqlClient.request<{ setOfferAmount: OfferNote }>(SET_OFFER_AMOUNT, {
          jobId,
          amount,
        })
      ).setOfferAmount,
    onSuccess: (note) => {
      queryClient.setQueryData(offerNoteKey(jobId), note);
    },
  });
}

/** Writes the offer notes again now (for example after you saved an AI key). */
export function useRewriteOfferNotes(jobId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () =>
      (
        await graphqlClient.request<{ rewriteOfferNotes: OfferNote }>(REWRITE_OFFER_NOTES, {
          jobId,
        })
      ).rewriteOfferNotes,
    onSuccess: (note) => {
      queryClient.setQueryData(offerNoteKey(jobId), note);
    },
  });
}
