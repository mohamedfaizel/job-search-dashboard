'use client';

import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { GuideTip } from './GuideTip';

/** One job for the prompt: its ad link, and the email job it completes when there is one. */
export interface PromptJob {
  url: string;
  title?: string;
  company?: string;
  /** The email job waiting for its full ad: "Add" then opens the form for that job. */
  jobId?: string;
}

/** Where Claude saves a job: Add a job by hand, for one email job when it is one. */
export function addLinkFor(origin: string, jobId?: string): string {
  const add = `${origin}/jobs/add?tab=manual`;
  return jobId ? `${add}&for=${encodeURIComponent(jobId)}` : add;
}

/**
 * "Copy prompt for Claude in Chrome": a prompt for the Claude browser extension. It opens each
 * ad, reads it and saves it with Add a job by hand. It uses the user's Claude plan, no AI key.
 * The prompt always says never to apply, sign in or send anything.
 * `aside` sits on the right of the "See the prompt" line (the One click tab's Skip title button).
 */
export function ClaudeChromePrompt({
  jobs,
  about = true,
  aside,
}: {
  jobs: PromptJob[];
  /** Show the ⓘ that explains the button. Off where a guide ⓘ already sits next to it. */
  about?: boolean;
  aside?: ReactNode;
}) {
  const t = useTranslations('ChromePrompt');
  const tf = useTranslations('AddJobs.form');
  const [copied, setCopied] = useState<'yes' | 'blocked' | null>(null);
  // The prompt as last built (it needs this page's address, so it's built on a click).
  const [shown, setShown] = useState('');
  if (jobs.length === 0) return null;

  const prompt = () => {
    const origin = window.location.origin;
    const lines = jobs.map((job, i) => {
      const values = { n: i + 1, url: job.url, add: addLinkFor(origin, job.jobId) };
      return job.title
        ? t('line', { ...values, title: job.title, company: job.company ?? '' })
        : t('lineLink', values);
    });
    return [
      t('intro', {
        title: tf('title'),
        company: tf('company'),
        city: tf('city'),
        workplace: tf('workplace'),
        url: tf('url'),
        description: tf('description'),
        save: tf('save'),
      }),
      t('never'),
      '',
      ...lines,
    ].join('\n');
  };

  const label = jobs.length > 1 ? t('buttonAll', { count: jobs.length }) : t('button');
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => {
            const text = prompt();
            setShown(text);
            navigator.clipboard.writeText(text).then(
              () => {
                setCopied('yes');
              },
              () => {
                setCopied('blocked');
              },
            );
          }}
          className="rounded-md border border-slate-900 bg-white px-2.5 py-1 text-xs font-semibold text-slate-900 hover:bg-slate-50"
        >
          {label}
        </button>
        <GuideTip
          id="claudeChrome"
          label={about ? t('about') : undefined}
          text={about ? t('tip') : undefined}
        />
      </div>
      {copied === 'yes' && (
        <p role="status" className="rounded-md bg-emerald-50 p-2 text-xs text-emerald-800">
          {t('copied')}
        </p>
      )}
      {copied === 'blocked' && (
        <p role="alert" className="rounded-md bg-amber-50 p-2 text-xs text-amber-900">
          {t('blocked')}
        </p>
      )}
      <div className="flex items-start gap-2">
        <details
          className="min-w-0 flex-1 text-xs"
          open={copied === 'blocked' || undefined}
          onToggle={(e) => {
            if (e.currentTarget.open) setShown(prompt());
          }}
        >
          <summary className="cursor-pointer text-slate-700 underline">{t('show')}</summary>
          <pre className="mt-1 max-h-48 overflow-auto rounded-md bg-slate-50 p-2 whitespace-pre-wrap text-slate-700 select-all">
            {shown}
          </pre>
        </details>
        {aside}
      </div>
    </div>
  );
}
