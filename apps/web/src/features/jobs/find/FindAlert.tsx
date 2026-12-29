'use client';

import type { ImportSource, SyncJobsInput, SyncJobsResult } from '@jobsearch/data';
import { findRows, keySkip, moreCount, moreSources } from '@jobsearch/data';
import { Check, ChevronDown, Download, X } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { useCallback, useRef, useState } from 'react';
import { Icon } from '../../../components/Icon';
import { Tip } from '../../../components/Tip';
import { useDismiss } from '../../../lib/use-dismiss';
import { useWarningText } from '../../add-jobs/useWarningText';

/**
 * Where the search messages float: the top-right corner, just under the menu bar. They sit over
 * the page, so the job table never moves down for them.
 */
const CORNER = 'fixed top-[4.5rem] right-4 z-40';

/**
 * A message that floats in the top-right corner until you close it with ✕. A click outside folds
 * it into a small pill in the same corner; the pill opens it again.
 */
export function FloatingAlert({
  pill,
  tone = 'ok',
  onClose,
  children,
}: {
  /** The pill's words when folded, e.g. "26 new". */
  pill: string;
  tone?: 'ok' | 'warn';
  onClose: () => void;
  children: ReactNode;
}) {
  const t = useTranslations('Jobs.find');
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(true);
  const fold = useCallback(() => {
    setOpen(false);
  }, []);
  useDismiss(open, box, fold);

  if (!open) {
    return (
      <div className={CORNER}>
        <button
          type="button"
          aria-expanded={false}
          aria-label={t('alertOpen', { what: pill })}
          onClick={() => {
            setOpen(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-full border-2 border-brand-400 bg-white px-3 py-1 text-sm font-semibold text-slate-900 shadow-lg hover:bg-brand-50"
        >
          <Icon icon={Check} size="xs" />
          {pill}
          <Icon icon={ChevronDown} size="xs" />
        </button>
      </div>
    );
  }

  return (
    <div
      ref={box}
      role={tone === 'warn' ? 'alert' : 'status'}
      className={`${CORNER} w-[min(22rem,calc(100vw-2rem))] rounded-xl border border-slate-200 border-t-4 bg-white p-3 text-sm text-slate-800 shadow-2xl ${
        tone === 'warn' ? 'border-t-amber-500' : 'border-t-brand-400'
      }`}
    >
      {/* No tooltip: everyone knows the ✕. */}
      <button
        type="button"
        aria-label={t('closeResult')}
        onClick={onClose}
        className="absolute top-2 right-2 inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 hover:text-slate-900"
      >
        <Icon icon={X} size="xs" />
      </button>
      {children}
    </div>
  );
}

/** After Find jobs: how many new jobs each board brought, and one button to get more. */
export function FindAlert({
  result,
  last,
  busy,
  onMore,
  onClose,
}: {
  result: SyncJobsResult;
  last: SyncJobsInput | null;
  busy: boolean;
  onMore: (sources: ImportSource[]) => void;
  onClose: () => void;
}) {
  const t = useTranslations('Jobs.find');
  const tSource = useTranslations('AddJobs.sync.sources');
  const errors = useTranslations('Errors');
  const warningText = useWarningText();
  const rows = findRows(result, last);
  const more = last ? moreSources(result, last) : [];
  const count = last ? moreCount(last) : 0;
  // A skipped board only sends an error code; its sentence may name the board.
  const reason = (code: string, source: string) => {
    if (!errors.has(code)) return code;
    const needed = [...(errors.raw(code) as string).matchAll(/\{(\w+)[,}]/g)].map((m) => m[1]);
    return needed.every((name) => name === 'source') ? errors(code, { source }) : code;
  };

  return (
    <FloatingAlert pill={t('alertPill', { count: result.created })} onClose={onClose}>
      <p className="pr-8 text-base font-semibold text-slate-900">
        {result.created === 0 && result.fetched === 0
          ? t('alertNone')
          : t('alertTitle', { count: result.created })}
      </p>
      <ul className="mt-2 divide-y divide-slate-100">
        {rows.map((row) => (
          <li key={row.source} className="flex items-center justify-between gap-3 py-1.5">
            {row.skipped ? (
              <>
                <span className="text-amber-800">
                  {tSource(`${row.source}.name`)}:{' '}
                  {reason(row.skipped, tSource(`${row.source}.name`))}
                </span>
                {keySkip(row.skipped) && (
                  <Link
                    href="/settings?tab=keys"
                    className="shrink-0 font-medium text-slate-900 underline"
                  >
                    {t('alertFix')}
                  </Link>
                )}
              </>
            ) : (
              <>
                <span>{tSource(`${row.source}.name`)}</span>
                <span className="font-semibold tabular-nums">+{row.created}</span>
              </>
            )}
          </li>
        ))}
      </ul>
      {result.created === 0 && result.fetched === 0 && (
        <p className="mt-1 text-xs text-slate-600">{t('noNew')}</p>
      )}
      {result.warnings.length > 0 && (
        <ul className="mt-2 list-disc space-y-0.5 pl-5 text-xs text-amber-900">
          {result.warnings.map((warning) => (
            <li key={warning}>{warningText(warning)}</li>
          ))}
        </ul>
      )}
      {more.length > 0 && (
        <Tip
          text={[
            t('moreAllTip', { count }),
            ...(more.includes('JOBHUNTER') ? [t('moreCredits', { count })] : []),
          ].join(' · ')}
        >
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              onMore(more);
            }}
            className="mt-3 inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 text-sm font-semibold text-brand-400 hover:bg-slate-800 disabled:opacity-50"
          >
            <Icon icon={Download} size="xs" />
            {busy ? t('moreLoading') : t('moreAll')}
          </button>
        </Tip>
      )}
    </FloatingAlert>
  );
}
