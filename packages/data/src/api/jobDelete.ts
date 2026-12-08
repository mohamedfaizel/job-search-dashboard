import { useMutation, useQueryClient } from '@tanstack/react-query';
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
        // The Quick panel's One click list and the Skipped count.
        queryClient.invalidateQueries({ queryKey: chromeJobsKey }),
        queryClient.invalidateQueries({ queryKey: alertJobsKey }),
      ]),
  });
}
