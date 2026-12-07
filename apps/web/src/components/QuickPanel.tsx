'use client';

import {
  setQueueOnly,
  useAppDispatch,
  useAppSelector,
  useApplyQueue,
  useChromeJobs,
} from '@jobsearch/data';
import { usePathname, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { ApplyQueuePanel } from '../features/jobs/components/ApplyQueuePanel';
import { OneClickPanel } from '../features/jobs/components/OneClickPanel';
import { SidePanel } from './SidePanel';

type Tab = 'oneClick' | 'queue';
const JOBS = '/jobs';

/**
 * The Quick panel: one button in the top bar, on every page, with the number of things to do.
 * It opens a side panel with tabs for the jobs that need one click and the Apply queue, so these
 * lists no longer push the job table down.
 */
export function QuickPanel() {
  const t = useTranslations('QuickPanel');
  const router = useRouter();
  const pathname = usePathname();
  const dispatch = useAppDispatch();
  const queueOnly = useAppSelector((state) => state.jobsTable.queueOnly);
  const oneClick = useChromeJobs().data?.total ?? 0;
  const queued = useApplyQueue().data?.length ?? 0;
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<Tab | null>(null);
  // Until you pick a tab, it opens where there is work: one click first, else the queue.
  const tab: Tab = picked ?? (oneClick > 0 || queued === 0 ? 'oneClick' : 'queue');
  const total = oneClick + queued;
  const counts: Record<Tab, number> = { oneClick, queue: queued };

  const openJob = (jobId: string) => {
    setOpen(false);
    router.push(`${JOBS}?job=${encodeURIComponent(jobId)}`);
  };
  const toggleQueueOnly = () => {
    dispatch(setQueueOnly(!queueOnly));
    if (pathname !== JOBS) router.push(JOBS);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
        }}
        aria-label={t('open', { count: total })}
        title={t('openHint', { oneClick, queued })}
        className="flex h-9 items-center gap-1.5 rounded-md border border-brand-400 px-2 text-brand-400 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-brand-400"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="h-5 w-5"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <path d="M15 4v16" />
          <path d="M7 12h5m-2-2 2 2-2 2" />
        </svg>
        {total > 0 && (
          <span className="rounded-full bg-brand-400 px-1.5 text-xs font-bold text-black tabular-nums">
            {total > 99 ? '99+' : total}
          </span>
        )}
      </button>
      {open && (
        <SidePanel
          wide
          title={t('title')}
          closeLabel={t('close')}
          onClose={() => {
            setOpen(false);
          }}
        >
          <div
            role="tablist"
            aria-label={t('title')}
            className="-mx-4 -mt-4 mb-4 flex border-b border-slate-200 bg-slate-50"
          >
            {(['oneClick', 'queue'] as const).map((key) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={tab === key}
                onClick={() => {
                  setPicked(key);
                }}
                className={`flex flex-1 items-center justify-center gap-1.5 border-b-[3px] px-2 py-2.5 text-sm ${
                  tab === key
                    ? 'border-brand-400 bg-white font-semibold text-slate-900'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                {t(key)}
                <span
                  className={`rounded-full px-1.5 text-xs tabular-nums ${
                    tab === key ? 'bg-slate-900 text-brand-400' : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  {counts[key]}
                </span>
              </button>
            ))}
          </div>
          <div role="tabpanel" aria-label={t(tab)}>
            {tab === 'oneClick' ? (
              oneClick > 0 ? (
                <OneClickPanel />
              ) : (
                <p className="text-sm text-slate-600">{t('noOneClick')}</p>
              )
            ) : (
              <ApplyQueuePanel
                onOpenJob={openJob}
                queueOnly={queueOnly}
                onToggleQueueOnly={toggleQueueOnly}
              />
            )}
          </div>
        </SidePanel>
      )}
    </>
  );
}
