'use client';

import type { Job, JobDeleteImpact } from '@jobsearch/data';
import { fetchJobDeleteImpact, useDeleteJobs } from '@jobsearch/data';
import { Check, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../../components/Icon';
import { Tip } from '../../components/Tip';
import { useErrorText } from '../../i18n/useErrorText';

/** How long "Job deleted · Undo" waits before the delete is really sent. */
export const DELETE_UNDO_MS = 10_000;

/** The confirm popup: the jobs, and what deleting them also removes (null while checking). */
interface Asking {
  jobs: Job[];
  impact: JobDeleteImpact | null;
  error: string | null;
}

interface Options {
  /** Each queued job's number in your Apply queue. */
  queueNumbers?: ReadonlyMap<string, number> | undefined;
  /** People found per job. */
  peopleCounts?: ReadonlyMap<string, number> | undefined;
}

/**
 * A job you never acted on: no status, not in the Apply queue, no People and not added by you.
 * Deleting one loses nothing else, so the row asks with a small ✓/✕ and the delete can be undone.
 */
export function isUntouched(job: Job, { queueNumbers, peopleCounts }: Options): boolean {
  return (
    job.applicationStatus === 'NONE' &&
    job.source !== 'MANUAL' &&
    !queueNumbers?.has(job.id) &&
    !(peopleCounts?.get(job.id) ?? 0)
  );
}

/**
 * The bin button's whole flow. An untouched job asks in its row (✓/✕); anything else, or many
 * jobs, opens a popup that lists what goes with them. Untouched jobs are sent to the server only
 * after the "Undo" time, so Undo just forgets them; jobs you worked on are deleted at once.
 */
export function useJobDelete(options: Options) {
  const errorText = useErrorText();
  const deleteJobs = useDeleteJobs();
  const [inlineId, setInlineId] = useState<string | null>(null);
  const [asking, setAsking] = useState<Asking | null>(null);
  const [waiting, setWaiting] = useState<Job[]>([]);
  // Deletes sent to the server whose table refresh hasn't come back yet. Their rows stay out of
  // the table until then, so a deleted row never pops back for a moment.
  const [sending, setSending] = useState<ReadonlySet<string>>(() => new Set());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const waitingRef = useRef<Job[]>([]);
  const deleteMutate = deleteJobs.mutate;

  /** Sends the deletes and keeps their rows hidden until the table has loaded again. */
  const mutate = useCallback(
    (ids: string[]) => {
      setSending((now) => new Set([...now, ...ids]));
      deleteMutate(ids, {
        // Done or failed, the table now shows the truth: a failed delete brings its rows back.
        onSettled: () => {
          setSending((now) => new Set([...now].filter((id) => !ids.includes(id))));
        },
      });
    },
    [deleteMutate],
  );

  /** Sends the deletes that wait for their Undo time, now. */
  const sendWaiting = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const ids = waitingRef.current.map((job) => job.id);
    waitingRef.current = [];
    setWaiting([]);
    if (ids.length > 0) mutate(ids);
  }, [mutate]);

  // Leaving My Jobs doesn't lose a delete you confirmed.
  useEffect(() => sendWaiting, [sendWaiting]);

  const ask = useCallback(
    (jobs: Job[], { inline = false } = {}) => {
      const one = jobs[0];
      if (inline && one && jobs.length === 1 && isUntouched(one, options)) {
        setInlineId(one.id);
        return;
      }
      setInlineId(null);
      setAsking({ jobs, impact: null, error: null });
      fetchJobDeleteImpact(jobs.map((job) => job.id)).then(
        (impact) => {
          setAsking((now) => (now?.jobs === jobs ? { ...now, impact } : now));
        },
        (error: unknown) => {
          setAsking((now) => (now?.jobs === jobs ? { ...now, error: errorText(error) } : now));
        },
      );
    },
    [options, errorText],
  );

  const confirm = useCallback(
    (jobs: Job[], canUndo: boolean) => {
      setInlineId(null);
      setAsking(null);
      if (!canUndo) {
        mutate(jobs.map((job) => job.id));
        return;
      }
      // A second delete while the first waits: the first is sent now, the new one waits.
      sendWaiting();
      waitingRef.current = jobs;
      setWaiting(jobs);
      timer.current = setTimeout(sendWaiting, DELETE_UNDO_MS);
    },
    [mutate, sendWaiting],
  );

  const undo = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    waitingRef.current = [];
    setWaiting([]);
  }, []);

  /** Rows waiting for their delete are left out of the table already. */
  const waitingIds = useMemo(
    () => new Set([...waiting.map((job) => job.id), ...sending]),
    [waiting, sending],
  );

  return {
    ask,
    confirm,
    undo,
    sendWaiting,
    inlineId,
    cancelInline: useCallback(() => {
      setInlineId(null);
    }, []),
    asking,
    cancelAsking: useCallback(() => {
      setAsking(null);
    }, []),
    waiting,
    waitingIds,
    error: deleteJobs.isError ? errorText(deleteJobs.error) : null,
  };
}

const BAR =
  'fixed inset-x-4 bottom-[calc(1rem+var(--tabbar))] z-30 mx-auto flex max-w-lg items-center gap-3 rounded-xl bg-slate-900 px-4 py-3 text-sm text-white shadow-lg';

/** "Job deleted · Undo", while the delete waits to be sent. */
export function DeleteUndoBar({
  jobs,
  onUndo,
  onDismiss,
}: {
  jobs: Job[];
  onUndo: () => void;
  onDismiss: () => void;
}) {
  const t = useTranslations('Jobs');
  if (jobs.length === 0) return null;
  return (
    <p role="status" className={BAR}>
      <span className="min-w-0 flex-1">
        {jobs.length === 1 ? t('delete.doneOne') : t('delete.doneMany', { count: jobs.length })}
      </span>
      <button
        type="button"
        onClick={onUndo}
        className="font-semibold text-brand-300 hover:text-brand-200"
      >
        {t('undo.undo')}
      </button>
      <Tip text={t('undo.dismiss')}>
        <button
          type="button"
          aria-label={t('undo.dismiss')}
          onClick={onDismiss}
          className="text-slate-400 hover:text-white"
        >
          <Icon icon={X} />
        </button>
      </Tip>
    </p>
  );
}

/** The confirm popup for many jobs, or a job you worked on. */
export function DeleteJobsDialog({
  asking,
  onConfirm,
  onCancel,
}: {
  asking: Asking | null;
  onConfirm: (jobs: Job[], canUndo: boolean) => void;
  onCancel: () => void;
}) {
  const t = useTranslations('Jobs.delete');
  const keep = useRef<HTMLButtonElement>(null);
  const open = asking !== null;
  // Focus starts on Keep, so Enter never deletes by accident; Escape keeps the jobs.
  useEffect(() => {
    if (!open) return;
    keep.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCancel();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onCancel]);
  if (!asking) return null;
  const { jobs, impact, error } = asking;
  const one = jobs.length === 1 ? jobs[0] : undefined;
  const worked = impact ? impact.jobs - impact.untouched : 0;
  const lines = impact
    ? [
        impact.tracked > 0 && t('tracked', { count: impact.tracked }),
        impact.kits > 0 && t('kits', { count: impact.kits }),
        impact.contacts > 0 && t('contacts', { count: impact.contacts }),
        impact.messages > 0 && t('messages', { count: impact.messages }),
        worked > 0 && t('extras', { count: worked }),
      ].filter((line): line is string => Boolean(line))
    : [];

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="delete-jobs-title"
        className="w-full max-w-md space-y-3 rounded-xl bg-white p-5 shadow-xl"
      >
        <h2 id="delete-jobs-title" className="text-lg font-semibold text-slate-900">
          {one
            ? t('titleOne', { title: one.title, company: one.company.name })
            : t('titleMany', { count: jobs.length })}
        </h2>
        {error && <p className="text-sm text-red-700">{t('checkFailed', { error })}</p>}
        {!impact && !error && <p className="text-sm text-slate-600">{t('checking')}</p>}
        {impact && lines.length === 0 && (
          <p className="text-sm text-slate-600">{t('untouched', { count: impact.jobs })}</p>
        )}
        {lines.length > 0 && (
          <div className="text-sm text-slate-700">
            <p>{t('alsoDeletes')}</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-5">
              {lines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
        )}
        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            ref={keep}
            onClick={onCancel}
            className="rounded-md px-3 py-2 text-sm font-medium text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50"
          >
            <Icon icon={X} size="xs" inline />
            {t('keep')}
          </button>
          <Tip text={t('confirmHint')}>
            <button
              type="button"
              disabled={!impact}
              onClick={() => {
                if (impact) onConfirm(jobs, worked === 0);
              }}
              className="rounded-md bg-red-600 px-3 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
            >
              <Icon icon={Check} size="xs" inline />
              {t('confirm')}
            </button>
          </Tip>
        </div>
      </div>
    </div>
  );
}
