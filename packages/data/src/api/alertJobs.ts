import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { graphqlClient } from './client';
import { queryKeys } from './hooks';
import { notificationsKey } from './notifications';
import {
  ALERT_JOBS,
  CHECK_ALERT_EMAILS,
  CHROME_JOBS,
  PASTE_CHROME_REPLY,
  SET_ALERT_CHROME_REMINDER,
  SET_ALERT_JOBS,
  SET_ALERT_SENDER,
} from './operations';
import type { AlertJobs, AlertRun, ChromeJobs, ChromeReply } from './types';

export const alertJobsKey = ['gmail', 'alertJobs'] as const;
export const chromeJobsKey = ['gmail', 'chromeJobs'] as const;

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

/** Sends the reply you copied from Claude in Chrome; the jobs are completed, closed or skipped. */
export function usePasteChromeReply() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (reply: string) =>
      (
        await graphqlClient.request<{ pasteChromeReply: ChromeReply }>(PASTE_CHROME_REPLY, {
          reply,
        })
      ).pasteChromeReply,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: chromeJobsKey });
      await queryClient.invalidateQueries({ queryKey: alertJobsKey });
      await queryClient.invalidateQueries({ queryKey: queryKeys.jobs });
      await queryClient.invalidateQueries({ queryKey: notificationsKey });
    },
  });
}
