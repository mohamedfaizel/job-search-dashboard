'use client';

import {
  setQueueOnly,
  useAppDispatch,
  useAppSelector,
  useApplyQueue,
  useChromeJobs,
  useSavedSearches,
} from '@jobsearch/data';
import type { SavedSearch } from '@jobsearch/data';
import { usePathname, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { SavedSearches } from '../features/add-jobs/components/SavedSearches';
import { ApplyQueuePanel } from '../features/jobs/components/ApplyQueuePanel';
import { OneClickPanel } from '../features/jobs/components/OneClickPanel';
import type { QuickTab as Tab } from './quickPanelEvents';
import { editSavedSearch, OPEN_QUICK_PANEL } from './quickPanelEvents';
import { SidePanel } from './SidePanel';

const JOBS = '/jobs';
const MARKET = '/jobs/add';
const TABS: readonly Tab[] = ['oneClick', 'queue', 'saved'];

/**
 * The Quick panel: one button in the top bar, on every page, with the number of things to do.
 * It opens a side panel with tabs for the jobs that need one click, the Apply queue and your saved
 * searches, so these lists no longer push the page down.
 */
export function QuickPanel() {
  const t = useTranslations('QuickPanel');
  const router = useRouter();
  const pathname = usePathname();
  const dispatch = useAppDispatch();
  const queueOnly = useAppSelector((state) => state.jobsTable.queueOnly);
  const oneClick = useChromeJobs().data?.total ?? 0;
  const queued = useApplyQueue().data?.length ?? 0;
  const saved = useSavedSearches().data?.length ?? 0;
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<Tab | null>(null);
  // Until you pick a tab, it opens where there is work: one click first, else the queue.
  const tab: Tab = picked ?? (oneClick > 0 || queued === 0 ? 'oneClick' : 'queue');
  const total = oneClick + queued;
  const counts: Record<Tab, number> = { oneClick, queue: queued, saved };

  // Other pages (the Job Market's "Saved searches" button) open the panel at a tab.
  useEffect(() => {
    const onOpen = (event: Event) => {
      setPicked((event as CustomEvent<Tab>).detail);
      setOpen(true);
    };
    window.addEventListener(OPEN_QUICK_PANEL, onOpen);
    return () => {
      window.removeEventListener(OPEN_QUICK_PANEL, onOpen);
    };
  }, []);

  const openJob = (jobId: string) => {
    setOpen(false);
    router.push(`${JOBS}?job=${encodeURIComponent(jobId)}`);
  };
  // "Edit" puts the search into the Job Market's import form, opening that page when needed.
  const editSearch = (search: SavedSearch) => {
    setOpen(false);
    if (pathname === MARKET) editSavedSearch(search);
    else router.push(`${MARKET}?edit=${search.id}`);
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
        title={t('openHint', { oneClick, queued, saved })}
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
            {TABS.map((key) => (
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
            {tab === 'oneClick' &&
              (oneClick > 0 ? (
                <OneClickPanel />
              ) : (
                <p className="text-sm text-slate-600">{t('noOneClick')}</p>
              ))}
            {tab === 'queue' && (
              <ApplyQueuePanel
                onOpenJob={openJob}
                queueOnly={queueOnly}
                onToggleQueueOnly={toggleQueueOnly}
              />
            )}
            {tab === 'saved' && <SavedSearches inPanel onLoad={editSearch} />}
          </div>
        </SidePanel>
      )}
    </>
  );
}
