import type { Job } from '@jobsearch/data';
import { useCallback, useState } from 'react';

const STORAGE_KEY = 'jobsearch.dashboard.applying';
/** After a week, an unanswered "Did you apply?" is dropped. */
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/** A posting you opened from the Apply kit, waiting for "Did you apply?". */
export interface PendingApply {
  id: string;
  title: string;
  company: string;
  openedAt: number;
}

/**
 * Each account has its own list in this browser. One shared list showed the next person who
 * logged in here a question about the first person's job (and "not found" when they said Yes).
 */
export function pendingAppliesKey(userId: number): string {
  return `${STORAGE_KEY}.u${String(userId)}`;
}

function load(userId: number | undefined): PendingApply[] {
  if (userId === undefined) return [];
  try {
    // The old list had no owner, so we can't tell whose jobs are in it: drop it.
    localStorage.removeItem(STORAGE_KEY);
    const saved: unknown = JSON.parse(localStorage.getItem(pendingAppliesKey(userId)) ?? '[]');
    if (!Array.isArray(saved)) return [];
    return (saved as PendingApply[]).filter(
      (p) => typeof p.id === 'string' && Date.now() - p.openedAt < MAX_AGE_MS,
    );
  } catch {
    return [];
  }
}

function save(userId: number | undefined, pending: PendingApply[]) {
  if (userId === undefined) return;
  try {
    localStorage.setItem(pendingAppliesKey(userId), JSON.stringify(pending));
  } catch {
    // Not saved this time: the question still shows until you reload.
  }
}

/**
 * The postings you went to apply on, for the logged-in user. Kept in this browser
 * (localStorage), so the question is still there when you come back from the job site, even
 * after closing the tab. Nothing shows until we know who is logged in.
 */
export function usePendingApplies(userId: number | undefined) {
  const [state, setState] = useState(() => ({ userId, pending: load(userId) }));
  let current = state;
  // Someone else logged in (or the user just loaded): switch to their own list.
  if (state.userId !== userId) {
    current = { userId, pending: load(userId) };
    setState(current);
  }
  const { pending } = current;

  const update = useCallback(
    (next: PendingApply[]) => {
      setState({ userId, pending: next });
      save(userId, next);
    },
    [userId],
  );

  const start = useCallback(
    (job: Job) => {
      if (userId === undefined) return;
      const rest = pending.filter((p) => p.id !== job.id);
      update([
        ...rest,
        { id: job.id, title: job.title, company: job.company.name, openedAt: Date.now() },
      ]);
    },
    [pending, update, userId],
  );
  const answer = useCallback(
    (id: string) => {
      update(pending.filter((p) => p.id !== id));
    },
    [pending, update],
  );

  return { pending, start, answer };
}
