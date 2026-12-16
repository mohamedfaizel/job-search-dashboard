import type { QueryClient } from '@tanstack/react-query';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { graphqlClient } from './client';
import {
  CONFIRM_EMAIL_CODE,
  CONFIRM_TWO_STEP_CODE,
  FINISH_ONBOARDING,
  GOOGLE_LOG_IN,
  LOG_IN,
  LOG_OUT,
  ME,
  RESEND_EMAIL_CODE,
  SET_LOCALE,
  SIGN_UP,
} from './operations';
import type { AuthStep, LogInInput, SignUpInput, User } from './types';

export const meKey = ['me'] as const;

/** Who is logged in: a User, or null when nobody is. */
export function useMe() {
  return useQuery({
    queryKey: meKey,
    queryFn: async () => {
      const data = await graphqlClient.request<{ me: User | null }>(ME);
      return data.me;
    },
    // Changes only when someone logs in or out, and those update the cache themselves.
    staleTime: Infinity,
  });
}

/** Swap in a new user: drop everything cached for the previous one first. */
function startSession(queryClient: QueryClient, user: User | null) {
  // Not queryClient.clear(): that would also drop the `me` query the app frame is watching,
  // and the page would never see the change.
  queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== meKey[0] });
  queryClient.setQueryData(meKey, user);
}

/** Once a step says DONE you are logged in: the cache switches to you. */
function afterStep(queryClient: QueryClient, step: AuthStep) {
  if (step.next === 'DONE' && step.user) startSession(queryClient, step.user);
}

/** Email and password. The answer may ask for a code next (EMAIL_CODE or TWO_STEP). */
export function useLogIn() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: LogInInput) =>
      (await graphqlClient.request<{ logIn: AuthStep }>(LOG_IN, { input })).logIn,
    onSuccess: (step) => {
      afterStep(queryClient, step);
    },
  });
}

/** A new account. Unless the answer is DONE, the emailed code comes next. */
export function useSignUp() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: SignUpInput) =>
      (await graphqlClient.request<{ signUp: AuthStep }>(SIGN_UP, { input })).signUp,
    onSuccess: (step) => {
      afterStep(queryClient, step);
    },
  });
}

/** The code screen: the emailed code, or the 2-step (authenticator or backup) code. */
export function useConfirmCode() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      step,
      ticket,
      code,
    }: {
      step: AuthStep['next'];
      ticket: string;
      code: string;
    }) => {
      if (step === 'TWO_STEP') {
        return (
          await graphqlClient.request<{ confirmTwoStepCode: AuthStep }>(CONFIRM_TWO_STEP_CODE, {
            ticket,
            code,
          })
        ).confirmTwoStepCode;
      }
      return (
        await graphqlClient.request<{ confirmEmailCode: AuthStep }>(CONFIRM_EMAIL_CODE, {
          ticket,
          code,
        })
      ).confirmEmailCode;
    },
    onSuccess: (step) => {
      afterStep(queryClient, step);
    },
  });
}

/** "Send again": a new emailed code. */
export function useResendCode() {
  return useMutation({
    mutationFn: async (ticket: string) =>
      (await graphqlClient.request<{ resendEmailCode: AuthStep }>(RESEND_EMAIL_CODE, { ticket }))
        .resendEmailCode,
  });
}

/** The phone app finishes Sign in with Google with what Google sent back. */
export function useGoogleLogIn() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (vars: { code: string; state: string }) =>
      (await graphqlClient.request<{ googleLogIn: AuthStep }>(GOOGLE_LOG_IN, vars)).googleLogIn,
    onSuccess: (step) => {
      afterStep(queryClient, step);
    },
  });
}

export function useLogOut() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => graphqlClient.request(LOG_OUT),
    onSuccess: () => {
      startSession(queryClient, null);
    },
  });
}

/** Saves the language you picked on your account, so it follows you to other devices. */
/** The first-login steps are done (or skipped): they don't show again. */
export function useFinishOnboarding() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () =>
      (await graphqlClient.request<{ finishOnboarding: User }>(FINISH_ONBOARDING)).finishOnboarding,
    onSuccess: (user) => {
      queryClient.setQueryData(meKey, user);
    },
  });
}

export function useSetLocale() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (locale: string) => {
      const data = await graphqlClient.request<{ setLocale: User }>(SET_LOCALE, { locale });
      return data.setLocale;
    },
    // Change it in the cache at once, so the page doesn't switch back while the save runs.
    onMutate: (locale) => {
      const before = queryClient.getQueryData<User | null>(meKey);
      if (before) queryClient.setQueryData(meKey, { ...before, locale });
      return { before };
    },
    onError: (_error, _locale, context) => {
      if (context?.before) queryClient.setQueryData(meKey, context.before);
    },
    onSuccess: (user) => {
      queryClient.setQueryData(meKey, user);
    },
  });
}
