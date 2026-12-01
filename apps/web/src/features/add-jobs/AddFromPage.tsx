'use client';

import type { PageCaptureResult } from '@jobsearch/data';
import { useAddJobFromPage, useUndoAddJob } from '@jobsearch/data';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { FlagStripe } from '../../components/FlagStripe';
import { JobHunterButton } from '../../components/JobHunterButton';
import { jobLink } from '../../components/NotificationBell';
import { useErrorText } from '../../i18n/useErrorText';
import { forgetGetItNow, readSentPage, recentGetItNow } from '../../lib/jobHunterButton';
import { AiProblemNote } from './components/AiProblemNote';
import { CheckPageJob } from './components/CheckPageJob';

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
        {add.data?.aiProblem && <AiProblemNote reason={add.data.aiProblem} />}
        {add.data?.outcome === 'NEEDS_CHECK' && add.data.draft && (
          <CheckPageJob draft={add.data.draft} />
        )}
        {add.data && add.data.outcome !== 'NEEDS_CHECK' && <Done result={add.data} />}
        {add.isError && (
          <div role="alert" className="space-y-2 rounded-md bg-red-50 p-3 text-sm text-red-800">
            <p>{errorText(add.error)}</p>
            <Link href="/jobs/add" className="font-semibold underline">
              {t('byHand')}
            </Link>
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
  const errorText = useErrorText();
  const undo = useUndoAddJob();
  const name = `${result.title} · ${result.company}`;
  const jobId = result.jobId ?? '';
  if (undo.isSuccess) {
    return (
      <p role="status" className="rounded-md bg-slate-100 p-3 text-sm text-slate-800">
        {t('undone', { name })}
      </p>
    );
  }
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
      {undo.isError && <p className="text-xs text-red-800">{errorText(undo.error)}</p>}
      <div className="flex flex-wrap gap-3">
        <Link href={jobLink(jobId)} className="font-semibold underline">
          {t('open')}
        </Link>
        {result.outcome === 'ADDED' && (
          <button
            type="button"
            disabled={undo.isPending}
            onClick={() => {
              undo.mutate(jobId);
            }}
            className="font-semibold underline"
          >
            {t('undo')}
          </button>
        )}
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
