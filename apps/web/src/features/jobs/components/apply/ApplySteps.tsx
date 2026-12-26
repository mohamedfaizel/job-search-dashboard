'use client';

import type { Job } from '@jobsearch/data';
import { ArrowRight, Check, ExternalLink, MousePointerClick, Send, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Icon } from '../../../../components/Icon';
import { Tip } from '../../../../components/Tip';
import { copyText } from './copy';

/** Set once the 3-picture guide was shown: after that, the short message is enough. */
export const GUIDE_SEEN_KEY = 'jobsearch.applyGuideSeen';

/** A simple drawing of the Claude symbol (an orange burst), to point at the browser extension. */
export function ClaudeMark({ size = 14 }: { size?: number }) {
  const rays = Array.from({ length: 12 }, (_, i) => {
    const a = (i * Math.PI) / 6 + 0.13 * (i % 3);
    return (
      <line
        key={i}
        x1="12"
        y1="12"
        x2={(12 + 10 * Math.cos(a)).toFixed(1)}
        y2={(12 + 10 * Math.sin(a)).toFixed(1)}
      />
    );
  });
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="#D97757"
      strokeWidth="2.6"
      strokeLinecap="round"
    >
      {rays}
    </svg>
  );
}

const Num = ({ n }: { n: number }) => (
  <b className="flex h-3.5 w-3.5 flex-none items-center justify-center rounded-full bg-amber-400 text-[9px] text-slate-900">
    {n}
  </b>
);

export const Key = ({ children }: { children: ReactNode }) => (
  <kbd className="rounded border border-b-2 border-slate-300 bg-white px-1 font-sans text-[10px] font-bold text-slate-900">
    {children}
  </kbd>
);

/** "Ctrl + V" as two keys. */
export const Paste = () => (
  <>
    <Key>Ctrl</Key>+<Key>V</Key>
  </>
);

/**
 * The Apply card: one gold button opens the posting and copies the Claude in Chrome prompt at
 * once. The three small steps above it say what to do next.
 */
export function ApplyCard({
  job,
  chromeText,
  onApplyStarted,
  onCopied,
}: {
  job: Job;
  chromeText: string;
  onApplyStarted: () => void;
  /** After the click: whether the prompt is on the clipboard. */
  onCopied: (copied: boolean) => void;
}) {
  const t = useTranslations('Jobs.applyCards');
  const step = 'inline-flex items-center gap-1 rounded-md bg-slate-800 px-1.5 py-0.5';
  return (
    <div className="flex min-h-36 flex-col gap-2 rounded-xl border border-slate-900 bg-slate-900 p-3.5 text-white">
      <div className="flex items-center gap-2">
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-400 text-slate-900">
          <Icon icon={Send} />
        </span>
        <h4 className="font-semibold text-amber-300">{t('applyTitle')}</h4>
      </div>
      <ol className="flex flex-wrap gap-1 text-[11px] text-slate-200" aria-label={t('stepsLabel')}>
        <li className={step}>
          <Num n={1} />
          <span className="text-amber-300">
            <Icon icon={MousePointerClick} size="xs" />
          </span>
          {t('step1')}
        </li>
        <li className={step}>
          <Num n={2} />
          <ClaudeMark size={13} />
          {t('step2')}
        </li>
        <li className={step}>
          <Num n={3} />
          <Paste />
        </li>
      </ol>
      {job.url ? (
        <Tip text={t('openHint')}>
          <a
            href={job.url}
            target="_blank"
            rel="noreferrer"
            onClick={() => {
              onApplyStarted();
              void copyText(chromeText).then(onCopied);
            }}
            className="mt-auto inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-amber-400 px-3 text-sm font-semibold text-slate-900 hover:bg-amber-300"
          >
            <Icon icon={ExternalLink} />
            {t('open')}
          </a>
        </Tip>
      ) : (
        <p className="mt-auto text-xs text-slate-300">{t('noLink')}</p>
      )}
    </div>
  );
}

/** A browser window, drawn simply, for the guide. */
function Browser({ ring, panel }: { ring?: boolean; panel?: boolean }) {
  return (
    <div className="flex h-40 flex-col overflow-hidden rounded-lg border border-slate-300 bg-white">
      <div className="flex items-center gap-1.5 bg-slate-100 px-2 py-1.5">
        <span className="flex-1 truncate rounded-full bg-white px-2 py-0.5 text-[10px] text-slate-500">
          careers.example.com/apply
        </span>
        <span
          className={`relative flex h-6 w-6 items-center justify-center rounded-md ${
            ring ? 'bg-white ring-2 ring-amber-400' : ''
          }`}
        >
          <ClaudeMark size={16} />
          {ring && (
            <span className="absolute top-3 left-3.5 text-slate-900">
              <Icon icon={MousePointerClick} size="xs" />
            </span>
          )}
        </span>
      </div>
      <div className="flex flex-1">
        <div className="flex-1 space-y-1.5 p-2.5">
          <div className="h-2 w-2/3 rounded bg-slate-300" />
          <div className="h-1.5 rounded bg-slate-200" />
          <div className="h-1.5 w-4/5 rounded bg-slate-200" />
          <div className="h-1.5 w-3/5 rounded bg-slate-200" />
        </div>
        {panel && (
          <div className="flex w-[48%] flex-col gap-1.5 border-l border-slate-200 bg-slate-50 p-2 text-[10px]">
            <span className="flex items-center gap-1 font-semibold text-slate-900">
              <ClaudeMark size={12} />
              Claude
            </span>
            <span className="rounded-md border-2 border-amber-400 bg-white p-1 text-slate-600">
              …
            </span>
            <span className="text-center text-xs">
              <Paste />
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * After the Apply click. The first time: three pictures of what to do (form opens, open the
 * Claude extension, paste). After that: one short message.
 */
export function ApplyGuide({
  copied,
  full,
  onClose,
}: {
  copied: boolean;
  full: boolean;
  onClose: () => void;
}) {
  const t = useTranslations('Jobs.applyCards');
  if (!copied) {
    return (
      <p role="status" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
        {t('copyFailed')}
      </p>
    );
  }
  const shot = (n: number, picture: ReactNode, caption: string) => (
    <figure className="space-y-1.5">
      {picture}
      <figcaption className="flex items-start justify-center gap-1.5 text-center text-xs text-slate-800">
        <span className="flex h-4 w-4 flex-none items-center justify-center rounded-full bg-slate-900 text-[10px] font-bold text-amber-300">
          {n}
        </span>
        {caption}
      </figcaption>
    </figure>
  );
  const arrow = (
    <span className="hidden pt-16 text-slate-400 sm:block">
      <Icon icon={ArrowRight} />
    </span>
  );
  return (
    <section
      aria-label={t('guideLabel')}
      className="space-y-3 rounded-xl border border-slate-200 p-3.5"
    >
      <div className="flex items-start gap-2">
        <p
          role="status"
          className="flex flex-1 flex-wrap items-center gap-1.5 rounded-lg border-l-4 border-amber-400 bg-slate-900 px-3 py-2 text-sm text-white"
        >
          <span className="text-amber-300">
            <Icon icon={Check} />
          </span>
          {t('copiedNow')} <Paste /> {t('thenEnter')}
        </p>
        <Tip text={t('closeGuide')}>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-50"
          >
            <Icon icon={X} />
          </button>
        </Tip>
      </div>
      {full && (
        <>
          <div className="grid items-start gap-2 sm:grid-cols-[1fr_auto_1fr_auto_1fr]">
            {shot(1, <Browser />, t('guide1'))}
            {arrow}
            {shot(2, <Browser ring />, t('guide2'))}
            {arrow}
            {shot(3, <Browser panel />, t('guide3'))}
          </div>
          <p className="text-xs text-slate-600">{t('guideNote')}</p>
        </>
      )}
    </section>
  );
}
