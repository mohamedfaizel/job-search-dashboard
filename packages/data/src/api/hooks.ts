import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { graphqlClient } from './client';
import { kitRunKey } from './kits';
import { notificationsKey } from './notifications';
import {
  CHECK_JOB_STILL_OPEN,
  CREATE_JOB,
  CREATE_SAVED_SEARCH,
  DELETE_SAVED_SEARCH,
  FUNNEL,
  JOB_TRUST,
  SALARY_RESEARCH,
  HIDDEN_JOB_COUNT,
  HIDE_JOB,
  IMPORT_BUDGET,
  JOB,
  JOB_AD,
  JOBS_PAGE,
  JOB_FILTER_OPTIONS,
  MARK_FOLLOWED_UP,
  MY_APPLICATIONS,
  RUN_SAVED_SEARCH,
  CONTINUE_IMPORT,
  SAVED_SEARCHES,
  SET_KIT_WRITES,
  SET_SAVED_SEARCH_AUTOPILOT,
  SET_SAVED_SEARCH_SCHEDULE,
  START_JOBS_VISIT,
  MY_TABLE_SETTINGS,
  SAVE_TABLE_SETTINGS,
  SYNC_JOBS,
  SYNC_RUNS,
  UNHIDE_JOB,
  UPDATE_JOB_STATUS,
  UPDATE_SAVED_SEARCH,
} from './operations';
import type {
  AutopilotRules,
  Funnel,
  JobTrust,
  SalaryResearch,
  Application,
  ApplicationStatus,
  CreateJobInput,
  ImportBudget,
  Job,
  JobFilterOptions,
  JobsPage,
  JobsPageArgs,
  SavedSearch,
  SavedSearchInput,
  ScheduleFrequency,
  SyncJobsInput,
  SyncJobsResult,
  SyncRun,
} from './types';

/** Query keys in one place, so mutations know exactly what to refresh. */
export const queryKeys = {
  jobs: ['jobs'] as const,
  jobsPage: (args: JobsPageArgs) => ['jobs', 'page', args] as const,
  filterOptions: ['jobs', 'filterOptions'] as const,
  job: (id: string) => ['jobs', 'one', id] as const,
  jobTrust: (id: string) => ['jobs', 'one', id, 'trust'] as const,
  jobAd: (id: string) => ['jobs', 'one', id, 'ad'] as const,
  salary: (id: string) => ['jobs', 'one', id, 'salary'] as const,
  // Under 'jobs', so anything that refreshes the jobs refreshes the count too.
  hiddenJobCount: ['jobs', 'hiddenCount'] as const,
  applications: ['jobs', 'applications'] as const,
  /** Under 'jobs', so a status change refreshes it too. */
  funnel: ['jobs', 'funnel'] as const,
  savedSearches: ['savedSearches'] as const,
  syncRuns: ['syncRuns'] as const,
  importBudget: ['importBudget'] as const,
  // Not under 'jobs': refreshing the jobs must not start a new visit.
  jobsVisit: ['jobsVisit'] as const,
  tableSettings: ['tableSettings'] as const,
  // Email alert jobs and the one-click jobs: they leave when you hide or apply to a job.
  alertJobs: ['gmail', 'alertJobs'] as const,
  chromeJobs: ['gmail', 'chromeJobs'] as const,
};

export function useJobsPage(args: JobsPageArgs, { enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    enabled,
    // Every argument is part of the key, so each filter/sort/page combination is cached.
    queryKey: queryKeys.jobsPage(args),
    queryFn: async () => {
      const data = await graphqlClient.request<{ jobsPage: JobsPage }>(JOBS_PAGE, { ...args });
      return data.jobsPage;
    },
    // Keep showing the current page while the next one loads, instead of flashing empty.
    placeholderData: keepPreviousData,
  });
}

/** One job by id. Pass null (or enabled: false) to fetch nothing. */
export function useJob(id: string | null, { enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    enabled: enabled && id !== null,
    queryKey: queryKeys.job(id ?? ''),
    queryFn: async () => {
      const data = await graphqlClient.request<{ job: Job }>(JOB, { id });
      return data.job;
    },
  });
}

/**
 * A job's ad text. Table pages leave it out to stay small, so it is loaded here when `known` is
 * undefined; a job that came with its text (`known` is a string or null) needs no request.
 */
export function useJobAd(id: string, known: string | null | undefined) {
  const query = useQuery({
    enabled: known === undefined,
    queryKey: queryKeys.jobAd(id),
    queryFn: async () => {
      const data = await graphqlClient.request<{ job: { description: string | null } }>(JOB_AD, {
        id,
      });
      return data.job.description;
    },
  });
  if (known !== undefined) return { description: known, loading: false };
  return { description: query.data ?? null, loading: query.isPending };
}

/** "Is this job real?" for one job: reposts, age and scam signs. Refreshed with the job. */
export function useJobTrust(id: string) {
  return useQuery({
    queryKey: queryKeys.jobTrust(id),
    queryFn: async () =>
      (await graphqlClient.request<{ jobTrust: JobTrust }>(JOB_TRUST, { id })).jobTrust,
  });
}

/** What similar jobs pay, a number to ask for, and a negotiation prompt for Claude. */
export function useSalaryResearch(jobId: string, { enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    enabled,
    queryKey: queryKeys.salary(jobId),
    queryFn: async () =>
      (
        await graphqlClient.request<{ salaryResearch: SalaryResearch }>(SALARY_RESEARCH, {
          jobId,
        })
      ).salaryResearch,
  });
}

export function useJobFilterOptions() {
  return useQuery({
    queryKey: queryKeys.filterOptions,
    queryFn: async () => {
      const data = await graphqlClient.request<{ jobFilterOptions: JobFilterOptions }>(
        JOB_FILTER_OPTIONS,
      );
      return data.jobFilterOptions;
    },
    staleTime: 60_000,
  });
}

export function useCreateJob() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateJobInput) => {
      const data = await graphqlClient.request<{ createJob: Job }>(CREATE_JOB, { input });
      return data.createJob;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.jobs }),
  });
}

/** Your tracker board: every job you gave a status, most recently moved first. */
export function useMyApplications() {
  return useQuery({
    queryKey: queryKeys.applications,
    queryFn: async () => {
      const data = await graphqlClient.request<{ myApplications: Application[] }>(MY_APPLICATIONS);
      return data.myApplications;
    },
  });
}

/** Your job search funnel: how far the jobs on your tracker got. */
export function useFunnel() {
  return useQuery({
    queryKey: queryKeys.funnel,
    queryFn: async () => (await graphqlClient.request<{ funnel: Funnel }>(FUNNEL)).funnel,
  });
}

export function useUpdateJobStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (vars: { id: string; status: ApplicationStatus }) => {
      const data = await graphqlClient.request<{
        updateJobStatus: Pick<Job, 'id' | 'applicationStatus'>;
      }>(UPDATE_JOB_STATUS, vars);
      return data.updateJobStatus;
    },
    // Optimistic update: move the card on the board right away instead of after the round trip.
    onMutate: async ({ id, status }) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.applications });
      const previous = queryClient.getQueryData<Application[]>(queryKeys.applications);
      if (previous) {
        queryClient.setQueryData<Application[]>(
          queryKeys.applications,
          previous.map((app) => (app.job.id === id ? { ...app, status } : app)),
        );
      }
      return { previous };
    },
    // If the server said no, put the board back the way it was.
    onError: (_error, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(queryKeys.applications, context.previous);
    },
    onSettled: () => refreshAfterJobChange(queryClient),
  });
}

/**
 * Opens the job's link to see if it is still open. A closed job comes back "expired", and every
 * list showing it refreshes. The API answers from memory if it checked in the last 10 minutes.
 */
export function useCheckJobStillOpen() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const data = await graphqlClient.request<{ checkJobStillOpen: Job }>(CHECK_JOB_STILL_OPEN, {
        id,
      });
      return data.checkJobStillOpen;
    },
    onSuccess: (job) => {
      queryClient.setQueryData(queryKeys.job(job.id), job);
      return queryClient.invalidateQueries({ queryKey: queryKeys.jobs });
    },
  });
}

/** Says you followed up on an application, so its "Follow up?" reminder waits another week. */
export function useMarkFollowedUp() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (jobId: string) => {
      const data = await graphqlClient.request<{ markFollowedUp: Application[] }>(
        MARK_FOLLOWED_UP,
        { jobId },
      );
      return data.markFollowedUp;
    },
    onSuccess: (applications) => {
      queryClient.setQueryData(queryKeys.applications, applications);
    },
  });
}

/** How many jobs you have hidden. */
export function useHiddenJobCount() {
  return useQuery({
    queryKey: queryKeys.hiddenJobCount,
    queryFn: async () => {
      const data = await graphqlClient.request<{ hiddenJobCount: number }>(HIDDEN_JOB_COUNT);
      return data.hiddenJobCount;
    },
  });
}

/** Hides a job from your table, or brings it back. Other users are not affected. */
export function useSetJobHidden() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, hidden }: { id: string; hidden: boolean }) => {
      await graphqlClient.request(hidden ? HIDE_JOB : UNHIDE_JOB, { id });
    },
    onSuccess: () => refreshAfterJobChange(queryClient),
  });
}

/**
 * Hiding a job or marking it applied changes every list that shows it: the table, the Apply
 * queue, the "one click" jobs and the notifications. They all refresh together.
 */
export function refreshAfterJobChange(queryClient: ReturnType<typeof useQueryClient>) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.jobs }),
    queryClient.invalidateQueries({ queryKey: queryKeys.chromeJobs }),
    queryClient.invalidateQueries({ queryKey: queryKeys.alertJobs }),
    queryClient.invalidateQueries({ queryKey: notificationsKey }),
  ]);
}

export function useSyncJobs() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: SyncJobsInput) => {
      const data = await graphqlClient.request<{ syncJobs: SyncJobsResult }>(SYNC_JOBS, { input });
      return data.syncJobs;
    },
    onSuccess: () => refreshAfterImport(queryClient),
  });
}

/** An import adds jobs and a history row, and changes a saved search's "last run". */
function refreshAfterImport(queryClient: ReturnType<typeof useQueryClient>) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.jobs }),
    queryClient.invalidateQueries({ queryKey: queryKeys.syncRuns }),
    queryClient.invalidateQueries({ queryKey: queryKeys.savedSearches }),
    queryClient.invalidateQueries({ queryKey: queryKeys.importBudget }),
  ]);
}

/** The scheduler imports while the page is open, so these queries check back every minute. */
const SCHEDULER_POLL_MS = 60_000;

export function useImportBudget() {
  return useQuery({
    queryKey: queryKeys.importBudget,
    queryFn: async () => {
      const data = await graphqlClient.request<{ importBudget: ImportBudget }>(IMPORT_BUDGET);
      return data.importBudget;
    },
    refetchInterval: SCHEDULER_POLL_MS,
  });
}

export function useSetSchedule() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (vars: { id: number; schedule: ScheduleFrequency; runAt: string }) => {
      const data = await graphqlClient.request<{ setSavedSearchSchedule: SavedSearch }>(
        SET_SAVED_SEARCH_SCHEDULE,
        { id: vars.id, input: { schedule: vars.schedule, runAt: vars.runAt } },
      );
      return data.setSavedSearchSchedule;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.savedSearches }),
  });
}

/** Saves a saved search's Autopilot rules. */
export function useSetAutopilot() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...input }: AutopilotRules & { id: number }) => {
      const data = await graphqlClient.request<{ setSavedSearchAutopilot: SavedSearch }>(
        SET_SAVED_SEARCH_AUTOPILOT,
        { id, input },
      );
      return data.setSavedSearchAutopilot;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.savedSearches }),
  });
}

/**
 * Settings › Apply kits: cover letters and form answers written by themselves, for all your saved
 * searches at once. What each switch shows now: on when every search has it on, off when none
 * does, null when they differ (or there is no saved search yet).
 */
export function kitWritesOf(searches: SavedSearch[] | undefined): {
  cover: boolean | null;
  answers: boolean | null;
} {
  const all = (key: 'kitWriteCover' | 'kitWriteAnswers') => {
    if (!searches?.length) return null;
    if (searches.every((s) => s[key])) return true;
    return searches.some((s) => s[key]) ? null : false;
  };
  return { cover: all('kitWriteCover'), answers: all('kitWriteAnswers') };
}

/** Sets the cover letter and/or form answers switch of every saved search. */
export function useSetKitWrites() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (vars: { cover?: boolean; answers?: boolean }) =>
      (await graphqlClient.request<{ setKitWrites: SavedSearch[] }>(SET_KIT_WRITES, vars))
        .setKitWrites,
    onSuccess: (searches) => {
      queryClient.setQueryData(queryKeys.savedSearches, searches);
    },
  });
}

export function useSavedSearches() {
  return useQuery({
    queryKey: queryKeys.savedSearches,
    queryFn: async () => {
      const data = await graphqlClient.request<{ savedSearches: SavedSearch[] }>(SAVED_SEARCHES);
      return data.savedSearches;
    },
    refetchInterval: SCHEDULER_POLL_MS,
  });
}

export function useSyncRuns(limit = 20) {
  return useQuery({
    queryKey: [...queryKeys.syncRuns, limit],
    queryFn: async () => {
      const data = await graphqlClient.request<{ syncRuns: SyncRun[] }>(SYNC_RUNS, { limit });
      return data.syncRuns;
    },
    refetchInterval: SCHEDULER_POLL_MS,
  });
}

/** Creates a saved search, or updates it when an id is given. */
export function useSaveSearch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, input }: { id?: number; input: SavedSearchInput }) => {
      if (id === undefined) {
        const data = await graphqlClient.request<{ createSavedSearch: SavedSearch }>(
          CREATE_SAVED_SEARCH,
          { input },
        );
        return data.createSavedSearch;
      }
      const data = await graphqlClient.request<{ updateSavedSearch: SavedSearch }>(
        UPDATE_SAVED_SEARCH,
        { id, input },
      );
      return data.updateSavedSearch;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.savedSearches }),
  });
}

export function useDeleteSavedSearch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      await graphqlClient.request(DELETE_SAVED_SEARCH, { id });
      return id;
    },
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.savedSearches }),
        queryClient.invalidateQueries({ queryKey: queryKeys.syncRuns }),
      ]),
  });
}

export function useRunSavedSearch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, resume = false }: { id: number; resume?: boolean }) => {
      const data = await graphqlClient.request<{ runSavedSearch: SyncJobsResult }>(
        RUN_SAVED_SEARCH,
        { id, resume },
      );
      return data.runSavedSearch;
    },
    onSuccess: () => {
      // Autopilot may have queued jobs and said so in the bell, and started writing their kits.
      void queryClient.invalidateQueries({ queryKey: notificationsKey });
      void queryClient.invalidateQueries({ queryKey: kitRunKey });
      return refreshAfterImport(queryClient);
    },
  });
}

/** "Continue" in the import history: fetch the pages an import left. */
export function useContinueImport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (runId: number) => {
      const data = await graphqlClient.request<{ continueImport: SyncJobsResult }>(
        CONTINUE_IMPORT,
        { runId },
      );
      return data.continueImport;
    },
    onSuccess: () => refreshAfterImport(queryClient),
  });
}

/** The Job posts filters and sort you saved (JSON text), or null if you never saved any. */
export function useTableSettings() {
  return useQuery({
    queryKey: queryKeys.tableSettings,
    queryFn: async () => {
      const data = await graphqlClient.request<{ myTableSettings: string | null }>(
        MY_TABLE_SETTINGS,
      );
      return data.myTableSettings;
    },
    // Read once when the page opens; the page itself is the newest copy after that.
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
  });
}

/** Saves the Job posts filters and sort. Nothing to refresh: the table already shows them. */
export function useSaveTableSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (settings: string) => {
      await graphqlClient.request(SAVE_TABLE_SETTINGS, { settings });
      return settings;
    },
    // Opening Job posts again in this visit must put back the newest copy, not the first one.
    onSuccess: (settings) => {
      queryClient.setQueryData(queryKeys.tableSettings, settings);
    },
  });
}

/**
 * Tells the API you opened Job posts, once per page load, and returns the time after which jobs
 * are New for this visit (null on your first visit). Kept for the whole page load, so the badges
 * don't move while you look around.
 */
export function useJobsVisit() {
  return useQuery({
    queryKey: queryKeys.jobsVisit,
    queryFn: async () => {
      const data = await graphqlClient.request<{ startJobsVisit: string | null }>(START_JOBS_VISIT);
      return data.startJobsVisit;
    },
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
  });
}
