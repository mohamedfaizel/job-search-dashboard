import { useEffect, useRef, useState } from 'react';
import { useSetJobHidden, useUpdateJobStatus } from './hooks';
import { useChangeApplyQueue } from './insights';
import type { ApplyQueueItem } from './types';

/** What one click on a queued job did: ✓ Applied, Hide, or ✕ out of the queue. */
export type QueueAction = 'applied' | 'hidden' | 'removed';

/** The last click, for the Undo bar. */
export interface QueueUndo {
  action: QueueAction;
  item: ApplyQueueItem;
}

/** How long the Undo bar stays after a click. */
export const QUEUE_UNDO_MS = 5000;

/**
 * The three row actions of the Apply queue (web and phone), each with a short Undo. One wrong
 * click takes a job out of the queue at once, so Undo puts it back: the tracker status it had
 * (after ✓), shown again (after Hide), and back in the queue at the end.
 */
export function useQueueActions() {
  const change = useChangeApplyQueue();
  const status = useUpdateJobStatus();
  const hidden = useSetJobHidden();
  const [last, setLast] = useState<QueueUndo | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // The click's own request: Undo waits for it, so the server never sees them the wrong way round.
  const running = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(
    () => () => {
      clearTimeout(timer.current);
    },
    [],
  );

  const run = (action: QueueAction, item: ApplyQueueItem) => {
    const id = item.jobId;
    const request =
      action === 'applied'
        ? status.mutateAsync({ id, status: 'APPLIED' })
        : action === 'hidden'
          ? hidden.mutateAsync({ id, hidden: true })
          : change.mutateAsync({ jobIds: [id], remove: true });
    // A failed request shows its error under the queue; Undo then has nothing to wait for.
    running.current = request.catch(() => undefined);
    clearTimeout(timer.current);
    setLast({ action, item });
    timer.current = setTimeout(() => {
      setLast(null);
    }, QUEUE_UNDO_MS);
  };

  const undo = async () => {
    if (!last) return;
    const { action, item } = last;
    const id = item.jobId;
    clearTimeout(timer.current);
    setLast(null);
    await running.current;
    try {
      if (action === 'applied') await status.mutateAsync({ id, status: item.applicationStatus });
      if (action === 'hidden') await hidden.mutateAsync({ id, hidden: false });
      await change.mutateAsync({ jobIds: [id] });
    } catch {
      // The mutation keeps its error, and the queue shows it.
    }
  };

  const dismiss = () => {
    clearTimeout(timer.current);
    setLast(null);
  };

  return {
    run,
    undo,
    dismiss,
    last,
    busy: change.isPending,
    error: change.error ?? status.error ?? hidden.error,
  };
}
