import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { graphqlClient } from './client';
import { queryKeys } from './hooks';
import { notificationsKey } from './notifications';
import {
  ADD_JOB_FROM_PAGE,
  ALERT_JOBS,
  ALERT_SETUP,
  CHECK_ALERT_EMAILS,
  CHROME_JOBS,
  DISMISS_WATCH_SUGGESTION,
  SET_ALERT_CHROME_REMINDER,
  SET_ALERT_JOBS,
  SET_ALERT_SENDER,
  SET_SKIP_RULES,
  SKIP_RULES,
  WATCH_COMPANY,
  WATCH_SUGGESTIONS,
} from './operations';
import type {
  AlertJobs,
  AlertRun,
  AlertSetup,
  ChromeJobs,
  PageCapture,
  PageCaptureResult,
  SkipRules,
  WatchSuggestion,
} from './types';

export const alertJobsKey = ['gmail', 'alertJobs'] as const;
export const chromeJobsKey = ['gmail', 'chromeJobs'] as const;
export const alertSetupKey = ['gmail', 'alertSetup'] as const;
export const watchSuggestionsKey = ['gmail', 'watchSuggestions'] as const;
export const skipRulesKey = ['gmail', 'skipRules'] as const;

/** Settings › Gmail: jobs from job alert emails (on/off, senders, how many were skipped). */
export function useAlertJobs(enabled = true) {
  return useQuery({
    queryKey: alertJobsKey,
    queryFn: async () =>
      (await graphqlClient.request<{ alertJobs: AlertJobs }>(ALERT_JOBS)).alertJobs,
    enabled,
  });
}

export function useSetAlertJobs() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (on: boolean) =>
      (await graphqlClient.request<{ setAlertJobs: boolean }>(SET_ALERT_JOBS, { on })).setAlertJobs,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: alertJobsKey }),
  });
}

/** Reads one board's alert emails, or stops reading them. */
export function useSetAlertSender() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { board: string; on: boolean }) =>
      (await graphqlClient.request<{ setAlertSender: boolean }>(SET_ALERT_SENDER, input))
        .setAlertSender,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: alertJobsKey }),
  });
}

/** Reads new job alert emails now, instead of waiting for the hourly check. */
export function useCheckAlertEmails() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () =>
      (await graphqlClient.request<{ checkAlertEmails: AlertRun }>(CHECK_ALERT_EMAILS))
        .checkAlertEmails,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: alertJobsKey });
      await queryClient.invalidateQueries({ queryKey: queryKeys.jobs });
      await queryClient.invalidateQueries({ queryKey: notificationsKey });
    },
  });
}

/** Settings › Gmail: the 8:00 reminder for jobs that need Claude in Chrome. */
export function useSetAlertChromeReminder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (on: boolean) =>
      (
        await graphqlClient.request<{ setAlertChromeReminder: boolean }>(
          SET_ALERT_CHROME_REMINDER,
          { on },
        )
      ).setAlertChromeReminder,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: alertJobsKey }),
  });
}

/** Alert jobs no free source had, and the next Claude in Chrome prompt's jobs. */
export function useChromeJobs() {
  return useQuery({
    queryKey: chromeJobsKey,
    queryFn: async () =>
      (await graphqlClient.request<{ chromeJobs: ChromeJobs }>(CHROME_JOBS)).chromeJobs,
  });
}

/**
 * The "+ Job Hunter" button: sends the job page open in your browser. A waiting email job gets
 * its full ad, or the page is added as a new job.
 */
export function useAddJobFromPage() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: PageCapture) =>
      (
        await graphqlClient.request<{ addJobFromPage: PageCaptureResult }>(ADD_JOB_FROM_PAGE, {
          input,
        })
      ).addJobFromPage,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: chromeJobsKey });
      await queryClient.invalidateQueries({ queryKey: alertJobsKey });
      await queryClient.invalidateQueries({ queryKey: queryKeys.jobs });
    },
  });
}

/** Saved search › Get this search by email too: each board's alert, with a filled-in link. */
export function useAlertSetup(searchId: number, enabled = true) {
  return useQuery({
    queryKey: [...alertSetupKey, searchId],
    queryFn: async () =>
      (await graphqlClient.request<{ alertSetup: AlertSetup[] }>(ALERT_SETUP, { searchId }))
        .alertSetup,
    enabled,
  });
}

/** Companies from 3+ of your alerts whose career page you could watch. */
export function useWatchSuggestions() {
  return useQuery({
    queryKey: watchSuggestionsKey,
    queryFn: async () =>
      (await graphqlClient.request<{ watchSuggestions: WatchSuggestion[] }>(WATCH_SUGGESTIONS))
        .watchSuggestions,
  });
}

/** Adds a company's career page to a saved search. Returns that search's name. */
export function useWatchCompany() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (companyId: number) =>
      (await graphqlClient.request<{ watchCompany: string }>(WATCH_COMPANY, { companyId }))
        .watchCompany,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: watchSuggestionsKey });
      await queryClient.invalidateQueries({ queryKey: queryKeys.savedSearches });
    },
  });
}

/** "No thanks": the company isn't suggested again. */
export function useDismissWatchSuggestion() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (companyId: number) =>
      (
        await graphqlClient.request<{ dismissWatchSuggestion: boolean }>(DISMISS_WATCH_SUGGESTION, {
          companyId,
        })
      ).dismissWatchSuggestion,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: watchSuggestionsKey }),
  });
}

/** Profile › Jobs I never want. */
export function useSkipRules() {
  return useQuery({
    queryKey: skipRulesKey,
    queryFn: async () =>
      (await graphqlClient.request<{ skipRules: SkipRules }>(SKIP_RULES)).skipRules,
  });
}

/** Saves the whole list and the German switch; the next alert check skips by them. */
export function useSetSkipRules() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: SkipRules) =>
      (await graphqlClient.request<{ setSkipRules: SkipRules }>(SET_SKIP_RULES, { input }))
        .setSkipRules,
    onSuccess: (rules) => {
      queryClient.setQueryData(skipRulesKey, rules);
    },
  });
}
