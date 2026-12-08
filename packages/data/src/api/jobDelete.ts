import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { alertJobsKey, chromeJobsKey } from './alertJobs';
import { graphqlClient } from './client';
import { queryKeys } from './hooks';
import { peopleKeys } from './people';

/**
 * Deleting jobs from your list for good (the bin button). The server deletes your own data for
 * them too, and remembers the posting so searches don't bring it back for 90 days.
 */

/** What a delete would also remove, for the confirm popup. Only your own data. */
export interface JobDeleteImpact {
  /** Jobs on your list that would be deleted. */
  jobs: number;
  /** Of those, the ones you never acted on. */
  untouched: number;
  /** With a tracker status (Saved, Applied…). */
  tracked: number;
  /** Apply kits (resume and cover letter). */
  kits: number;
  /** Links to People contacts (the people stay). */
  contacts: number;
  /** Outreach message threads written for these jobs. */
  messages: number;
}

export const DELETE_JOBS = /* GraphQL */ `
  mutation DeleteJobs($ids: [ID!]!) {
    deleteJobs(ids: $ids)
  }
`;

export const JOB_DELETE_IMPACT = /* GraphQL */ `
  query JobDeleteImpact($ids: [ID!]!) {
    jobDeleteImpact(ids: $ids) {
      jobs
      untouched
      tracked
      kits
      contacts
      messages
    }
  }
`;

/** Asks once, when the bin is clicked: not cached, so it always counts what is there now. */
export async function fetchJobDeleteImpact(ids: string[]): Promise<JobDeleteImpact> {
  const data = await graphqlClient.request<{ jobDeleteImpact: JobDeleteImpact }>(
    JOB_DELETE_IMPACT,
    { ids },
  );
  return data.jobDeleteImpact;
}

/** Deletes jobs from your list. Returns how many were deleted. */
export function useDeleteJobs() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (ids: string[]) => {
      const data = await graphqlClient.request<{ deleteJobs: number }>(DELETE_JOBS, { ids });
      return data.deleteJobs;
    },
    // The table, counts, tracker and Apply queue all live under 'jobs'; People counts too.
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.jobs }),
        queryClient.invalidateQueries({ queryKey: peopleKeys.counts }),
        queryClient.invalidateQueries({ queryKey: jobCleanupKey }),
        // The Quick panel's One click list and the Skipped count.
        queryClient.invalidateQueries({ queryKey: chromeJobsKey }),
        queryClient.invalidateQueries({ queryKey: alertJobsKey }),
      ]),
  });
}

/** Settings › Account › Job clean-up. */
export interface JobCleanup {
  /** Untouched jobs leave your list after this many days (3, 7, 14, 30). Null = Off. */
  days: number | null;
  /** Jobs skipped by your rules are deleted after this many days (30, 60, 90). Null = never. */
  skippedDays: number | null;
  lastRunAt: string | null;
  lastRemoved: number | null;
  /** Jobs the next nightly run would remove with these settings. */
  dueTonight: number;
  /** True until the first clean-up has warned you in the bell (it deletes two nights later). */
  waitsForWarning: boolean;
}

export type JobCleanupInput = Pick<JobCleanup, 'days' | 'skippedDays'>;

const CLEANUP_FIELDS = 'days skippedDays lastRunAt lastRemoved dueTonight waitsForWarning';

export const JOB_CLEANUP = /* GraphQL */ `
  query JobCleanup {
    jobCleanup { ${CLEANUP_FIELDS} }
  }
`;

export const SET_JOB_CLEANUP = /* GraphQL */ `
  mutation SetJobCleanup($input: JobCleanupInput!) {
    setJobCleanup(input: $input) { ${CLEANUP_FIELDS} }
  }
`;

export const jobCleanupKey = ['jobCleanup'] as const;

export function useJobCleanup() {
  return useQuery({
    queryKey: jobCleanupKey,
    queryFn: async () =>
      (await graphqlClient.request<{ jobCleanup: JobCleanup }>(JOB_CLEANUP)).jobCleanup,
  });
}

/** Saves both choices at once (the server sets both). */
export function useSetJobCleanup() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: JobCleanupInput) =>
      (await graphqlClient.request<{ setJobCleanup: JobCleanup }>(SET_JOB_CLEANUP, { input }))
        .setJobCleanup,
    onSuccess: (data) => queryClient.setQueryData(jobCleanupKey, data),
  });
}
