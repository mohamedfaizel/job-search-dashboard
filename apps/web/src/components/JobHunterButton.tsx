'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useRef } from 'react';
import { Tip } from '@/components/Tip';
import { bookmarkletFor } from '../lib/jobHunterButton';
import { GuideTip } from './GuideTip';

/**
 * The "+ Job Hunter" bookmark to drag to your bookmark bar, with the two steps. React won't
 * render a javascript: link, so the address is set on the element after it is drawn.
 */
export function JobHunterButton() {
  const t = useTranslations('JobHunterButton');
  const link = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    // Only this app's own plain address goes into the bookmark; anything else leaves it unset.
    const origin = window.location.origin;
    if (!/^https?:\/\/[a-z0-9.-]+(:\d{1,5})?$/i.test(origin)) return;
    // The bookmark is a javascript: link by design; it only opens this app with the page's text.
    link.current?.setAttribute('href', bookmarkletFor(origin)); // NOSONAR
  }, []);
  return (
    <div className="space-y-2 text-sm text-slate-700">
      <div className="flex flex-wrap items-center gap-2">
        {/* The href is set after drawing (React refuses javascript: links); dragged, not clicked. */}
        <Tip text={t('dragTip')}>
          {/* eslint-disable-next-line jsx-a11y/anchor-is-valid */}
          <a
            ref={link}
            draggable
            className="cursor-grab rounded-md bg-slate-900 px-3 py-1.5 font-semibold text-brand-400 ring-2 ring-brand-400 ring-offset-1"
          >
            {t('name')}
          </a>
        </Tip>
        <span className="text-xs text-slate-600">{t('drag')}</span>
        <GuideTip id="jobHunterButton" />
      </div>
      <ol className="list-decimal space-y-0.5 pl-5 text-xs text-slate-600">
        <li>{t('step1')}</li>
        <li>{t('step2')}</li>
      </ol>
      <p className="text-xs text-slate-500">{t('safe')}</p>
    </div>
  );
}
