import { useState } from 'react';
import { useChromeJobs } from './alertJobs';
import { useDeleteJobs } from './jobDelete';

/**
 * The One click list's state, shared by the website's Quick panel and the phone's Today card:
 * the jobs, ✕ to remove one, and the "Skip titles with" box. "Skip title" opens the box, and a
 * ✕ opens it too, naming the job it removed.
 */
export function useOneClick() {
  const jobs = useChromeJobs();
  const remove = useDeleteJobs();
  const [removed, setRemoved] = useState<string | null>(null);
  const [skipOpen, setSkipOpen] = useState(false);
  const total = jobs.data?.total ?? 0;
  const closeSkip = () => {
    setSkipOpen(false);
    setRemoved(null);
  };
  return {
    jobs,
    remove,
    total,
    list: jobs.data?.batch ?? [],
    /** Nothing to show: no job, no error, and no "Removed …" box waiting. */
    hidden: total === 0 && !jobs.error && !removed,
    removed,
    skipOpen,
    closeSkip,
    toggleSkip: () => {
      if (skipOpen) closeSkip();
      else setSkipOpen(true);
    },
    removeJob: (job: { jobId: string; title: string }) => {
      remove.mutate([job.jobId], {
        onSuccess: () => {
          setRemoved(job.title);
          setSkipOpen(true);
        },
      });
    },
  };
}
