'use client';

import type { PageCaptureResult } from '@jobsearch/data';
import { getErrorCode, useAddJobFromPage } from '@jobsearch/data';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { FlagStripe } from '../../components/FlagStripe';
import { JobHunterButton } from '../../components/JobHunterButton';
import { jobLink } from '../../components/NotificationBell';
import { useErrorText } from '../../i18n/useErrorText';
import { forgetGetItNow, readSentPage, recentGetItNow } from '../../lib/jobHunterButton';

/**
 * The small window the "+ Job Hunter" bookmark opens. It reads the page you were on from the
 * "#" part of its address (never sent to a server), sends it to the API once, and says what
 * happened. Without a page it shows how to set the button up.
 */
export function AddFromPage() {
  const t = useTranslations('AddFromPage');
  const errorText = useErrorText();
  const add = useAddJobFromPage();
  const [missing, setMissing] = useState(false);
  const sent = useRef(false);

  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    const page = readSentPage(window.location.hash);
    // The page text leaves the address bar and history right away.
    window.history.replaceState(null, '', window.location.pathname);
    if (!page) {
      // The "#" part only exists in the browser, so it can only be read after the first draw.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setMissing(true);
      return;
    }
    const forJobId = recentGetItNow();
    add.mutate(forJobId ? { ...page, forJobId } : page, {
      onSuccess: (result) => {
        if (result.outcome === 'COMPLETED') forgetGetItNow();
      },
    });
  }, [add]);

  const code = getErrorCode(add.error)?.code;
  return (
    <main className="min-h-screen bg-white">
      <FlagStripe />
      <div className="mx-auto max-w-md space-y-4 p-5">
        <h1 className="text-lg font-semibold text-slate-900">{t('title')}</h1>
        {add.isPending && (
          <p role="status" className="text-sm text-slate-700">
            {t('reading')}
          </p>
        )}
        {add.data && <Done result={add.data} />}
        {add.isError && (
          <div role="alert" className="space-y-2 rounded-md bg-red-50 p-3 text-sm text-red-800">
            <p>{errorText(add.error)}</p>
            {code === 'NO_JOB_INFO' && (
              <Link href="/jobs/add" className="font-semibold underline">
                {t('byHand')}
              </Link>
            )}
          </div>
        )}
        {missing && (
          <div className="space-y-3">
            <p className="text-sm text-slate-700">{t('noPage')}</p>
            <JobHunterButton />
          </div>
        )}
      </div>
    </main>
  );
}

function Done({ result }: { result: PageCaptureResult }) {
  const t = useTranslations('AddFromPage');
  const name = `${result.title} · ${result.company}`;
  return (
    <div role="status" className="space-y-2 rounded-md bg-emerald-50 p-3 text-sm text-emerald-900">
      <p className="font-semibold">
        {result.outcome === 'COMPLETED'
          ? t('completed', { name })
          : result.outcome === 'ADDED'
            ? t('added', { name })
            : t('already', { name })}
      </p>
      <p className="text-xs">{t(`via.${result.via}`)}</p>
      {result.skipped && <p className="text-xs text-amber-800">{t('skipped')}</p>}
      <div className="flex flex-wrap gap-3">
        <Link href={jobLink(result.jobId)} className="font-semibold underline">
          {t('open')}
        </Link>
        <button
          type="button"
          onClick={() => {
            window.close();
          }}
          className="underline"
        >
          {t('close')}
        </button>
      </div>
    </div>
  );
}
