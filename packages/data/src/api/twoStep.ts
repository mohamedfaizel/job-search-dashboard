import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { graphqlClient } from './client';
import {
  CONFIRM_TWO_STEP,
  GOOGLE_LOG_IN_URL,
  START_TWO_STEP,
  STOP_TWO_STEP,
  TWO_STEP_STATUS,
} from './operations';
import type { TwoStepSetup, TwoStepStatus } from './types';

const twoStepKey = ['twoStep'] as const;

/** Is 2-step login on, since when, and how many backup codes are left. */
export function useTwoStepStatus() {
  return useQuery({
    queryKey: twoStepKey,
    queryFn: async () =>
      (await graphqlClient.request<{ twoStepStatus: TwoStepStatus }>(TWO_STEP_STATUS))
        .twoStepStatus,
  });
}

/** A new secret and QR code to scan with an authenticator app. */
export function useStartTwoStep() {
  return useMutation({
    mutationFn: async () =>
      (await graphqlClient.request<{ startTwoStep: TwoStepSetup }>(START_TWO_STEP)).startTwoStep,
  });
}

/** The first code from the app: 2-step login is on. Returns the 10 backup codes, once. */
export function useConfirmTwoStep() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (code: string) =>
      (await graphqlClient.request<{ confirmTwoStep: string[] }>(CONFIRM_TWO_STEP, { code }))
        .confirmTwoStep,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: twoStepKey }),
  });
}

/** Turns 2-step login off with a current code. */
export function useStopTwoStep() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (code: string) =>
      (await graphqlClient.request<{ stopTwoStep: boolean }>(STOP_TWO_STEP, { code })).stopTwoStep,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: twoStepKey }),
  });
}

/** Google's sign-in page for Sign in with Google (the phone opens it in the browser). */
export async function googleLogInUrl(app: boolean, invite?: string | null): Promise<string | null> {
  const data = await graphqlClient.request<{ googleLogInUrl: { url: string | null } }>(
    GOOGLE_LOG_IN_URL,
    { app, invite: invite ?? null },
  );
  return data.googleLogInUrl.url;
}
