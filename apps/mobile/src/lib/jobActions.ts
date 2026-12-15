import type { Job, JobFilterInput } from '@jobsearch/data';
import { useSetJobHidden, useUpdateJobStatus } from '@jobsearch/data';

/** The status menu over the job list, daily use first, like the website's status cards. */
export const JOB_VIEWS = ['all', 'new', 'saved', 'applied', 'skipped', 'hidden'] as const;
export type JobView = (typeof JOB_VIEWS)[number];

/** In these views a job is already out of the list, so the "hide" action brings it back. */
export const isHiddenView = (view: JobView) => view === 'skipped' || view === 'hidden';

/**
 * What the API is asked for: the chip, plus the words you typed. "New" means added since your
 * last visit; before the first visit it shows everything.
 */
export function filterFor(view: JobView, search: string, since: string | null): JobFilterInput {
  const words = search.trim();
  const filter: JobFilterInput = words ? { search: words } : {};
  if (view === 'new' && since) filter.createdAfter = since;
  if (view === 'saved') filter.applicationStatuses = ['SAVED'];
  if (view === 'applied') filter.applicationStatuses = ['APPLIED'];
  if (view === 'skipped') filter.skipped = true;
  if (view === 'hidden') filter.hidden = true;
  return filter;
}

/** Bookmarked = the tracker's Saved. Applied, Interviewing and so on are already tracked. */
export function bookmarkState(job: Pick<Job, 'applicationStatus'>) {
  const saved = job.applicationStatus === 'SAVED';
  return { saved, tracked: job.applicationStatus !== 'NONE' && !saved };
}

/**
 * Bookmark and Hide for one job, the same two actions as the website's row buttons. In the
 * Skipped and Hidden lists, "hide" brings the job back instead.
 */
export function useJobActions() {
  const status = useUpdateJobStatus();
  const hidden = useSetJobHidden();
  return {
    busy: status.isPending || hidden.isPending,
    error: status.error ?? hidden.error,
    toggleBookmark: (job: Pick<Job, 'id' | 'applicationStatus'>) => {
      const { saved, tracked } = bookmarkState(job);
      if (tracked) return;
      status.mutate({ id: job.id, status: saved ? 'NONE' : 'SAVED' });
    },
    setHidden: (job: Pick<Job, 'id'>, hide: boolean) => {
      hidden.mutate({ id: job.id, hidden: hide });
    },
  };
}
