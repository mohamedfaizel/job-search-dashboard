import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { graphqlClient } from './client';
import { queryKeys } from './hooks';
import { notificationsKey } from './notifications';
import { ALERT_JOBS, CHECK_ALERT_EMAILS, SET_ALERT_JOBS, SET_ALERT_SENDER } from './operations';
import type { AlertJobs, AlertRun } from './types';

export const alertJobsKey = ['gmail', 'alertJobs'] as const;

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
