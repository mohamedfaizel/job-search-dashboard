'use client';

import { useSetupProgress } from '@jobsearch/data';
import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';
import { Icon } from './Icon';
import { SetupChecklist } from './SetupChecklist';
import { Tip } from './Tip';

/**
 * The gold ring in the header: how much of your set-up is done. A click lists the steps with
 * "Do it" for each open one. At 100% the ring goes away. It never blocks anything: the app works
 * without AI or paid sources.
 */
export function SetupRing() {
  const t = useTranslations('Common.setup');
  const { progress, loading } = useSetupProgress();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  if (loading || progress.percent >= 100) return null;
  const label = t('ring', { percent: progress.percent });

  return (
    <div ref={rootRef} className="relative">
      <Tip text={label}>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          aria-label={label}
          onClick={() => {
            setOpen((o) => !o);
          }}
          className="gold-pulse-once grid h-9 w-9 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-400"
          style={{
            background: `conic-gradient(var(--color-brand-400) 0 ${progress.percent}%, #525252 ${progress.percent}% 100%)`,
          }}
        >
          <span className="grid h-7 w-7 place-items-center rounded-full bg-black text-[10px] font-bold text-white">
            {progress.percent}%
          </span>
        </button>
      </Tip>
      <div
        id={panelId}
        hidden={!open}
        className="absolute right-0 z-40 mt-2 w-80 rounded-lg border border-slate-200 bg-white p-3 text-slate-900 shadow-xl"
      >
        <p className="text-sm font-semibold">
          {t('title')}{' '}
          <span className="font-normal text-slate-500">
            {t('count', { done: progress.done, total: progress.total })}
          </span>
        </p>
        <SetupChecklist
          steps={progress.steps}
          onNavigate={() => {
            setOpen(false);
          }}
        />
        <p className="mt-1 text-xs text-slate-500">{t('neverBlocks')}</p>
      </div>
    </div>
  );
}

/**
 * My Jobs' thin gold bar while set-up isn't finished: the next open step, with "Do it". ✕ hides it
 * until you open the app again.
 */
export function SetupBar() {
  const t = useTranslations('Common.setup');
  const { progress, loading } = useSetupProgress();
  const [hidden, setHidden] = useState(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.sessionStorage.getItem(BAR_KEY) === '1';
    } catch {
      return false;
    }
  });
  const open = progress.steps.filter((step) => !step.done);
  if (loading || hidden || !open.length) return null;
  return (
    <div
      role="region"
      aria-label={t('title')}
      className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-400 bg-amber-50 px-3 py-1.5 text-sm"
    >
      <span className="font-semibold">{t('ring', { percent: progress.percent })}</span>
      <span className="text-slate-700">
        {t('left', {
          count: open.length,
          steps: open.map((step) => t(`steps.${step.id}`)).join(', '),
        })}
      </span>
      <div className="min-w-64 flex-1">
        <SetupChecklist steps={open.slice(0, 1)} />
      </div>
      <Tip text={t('hideBar')}>
        <button
          type="button"
          aria-label={t('hideBar')}
          onClick={() => {
            setHidden(true);
            try {
              window.sessionStorage.setItem(BAR_KEY, '1');
            } catch {
              // Private windows can block storage; the bar just comes back next time.
            }
          }}
          className="rounded p-1 text-slate-500 hover:bg-amber-100"
        >
          <Icon icon={X} />
        </button>
      </Tip>
    </div>
  );
}

const BAR_KEY = 'jobsearch.setupBar.hidden';
