import { useMutation, useQueryClient } from '@tanstack/react-query';
import { graphqlClient } from './client';
import { queryKeys } from './hooks';
import type { Workplace } from './types';

/** A job read from one web page, ready for the Add-a-job-by-hand form. */
export interface JobPageDraft {
  title: string;
  companyName: string;
  url: string;
  city: string | null;
  countryCode: string | null;
  workplace: Workplace | null;
  description: string | null;
  /**
   * JOB_INFO: built into the page (no AI cost). AI: read by your AI key. PAGE: read from the page
   * itself without AI (title or company may be empty).
   */
  via: 'JOB_INFO' | 'AI' | 'PAGE';
  /** Why your AI key failed, when the free reading took over. */
  aiProblem?: string | null;
}

export const READ_JOB_PAGE = /* GraphQL */ `
  mutation ReadJobPage($url: String!) {
    readJobPage(url: $url) {
      title
      companyName
      url
      city
      countryCode
      workplace
      description
      via
      aiProblem
    }
  }
`;

export const UNDO_ADD_JOB = /* GraphQL */ `
  mutation UndoAddJob($id: ID!) {
    undoAddJob(id: $id)
  }
`;

/** Auto-add from a link: the app reads the job ad page. Saves nothing by itself. */
export function useReadJobPage() {
  return useMutation({
    mutationFn: async (url: string) =>
      (await graphqlClient.request<{ readJobPage: JobPageDraft }>(READ_JOB_PAGE, { url }))
        .readJobPage,
  });
}

/** Undo of "Save by itself": takes the job you just added off your list again. */
export function useUndoAddJob() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) =>
      (await graphqlClient.request<{ undoAddJob: boolean }>(UNDO_ADD_JOB, { id })).undoAddJob,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.jobs }),
  });
}
