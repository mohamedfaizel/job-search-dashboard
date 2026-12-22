'use client';

import { useJobInsights, useSetJobStories } from '@jobsearch/data';
import { Star } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Icon } from '../../../components/Icon';
import { Tip } from '../../../components/Tip';
import { useErrorText } from '../../../i18n/useErrorText';

/**
 * "Your stories for this job": your best Story bank stories for this job (at most 3, each
 * showing one of its skills), and the tick that lets the cover letter use them. Free, no AI.
 * Nothing shows until you have a story that fits.
 */
export function JobStories({ jobId }: { jobId: string }) {
  const t = useTranslations('Jobs.stories');
  const errorText = useErrorText();
  const insights = useJobInsights(jobId);
  const set = useSetJobStories();
  const stories = insights.data?.stories ?? [];
  if (!stories.length || !insights.data) return null;
  const on = insights.data.storiesInLetter;

  return (
    <section
      aria-labelledby={`job-stories-${jobId}`}
      className="mb-4 space-y-1.5 rounded-lg border border-amber-300 bg-amber-50/50 p-3 text-sm"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h3 id={`job-stories-${jobId}`} className="font-semibold text-slate-900">
          {t('title')}
        </h3>
        <Tip text={t('pickedTip')}>
          <span className="rounded bg-slate-900 px-1.5 text-xs text-white">{t('picked')}</span>
        </Tip>
        <Link href="/profile?tab=stories" className="ml-auto text-xs text-slate-700 underline">
          {t('open')}
        </Link>
      </div>
      <ul className="space-y-1">
        {stories.map((story) => (
          <li key={story.id} className="flex flex-wrap items-baseline gap-1.5">
            <Icon icon={Star} size="xs" className="text-amber-500" />
            <span className="font-medium text-slate-900">{story.title}</span>
            <span className="text-xs text-slate-600">
              {t('matches', { terms: story.matches.join(', ') })}
            </span>
          </li>
        ))}
      </ul>
      <Tip text={t('letterTip')}>
        <label className="flex w-fit cursor-pointer items-center gap-2 text-slate-700">
          <input
            type="checkbox"
            checked={on}
            disabled={set.isPending}
            onChange={(event) => {
              set.mutate({ jobId, on: event.target.checked });
            }}
            className="accent-slate-900"
          />
          {t('letter')}
        </label>
      </Tip>
      {set.isError && (
        <p role="alert" className="text-xs text-red-700">
          {errorText(set.error)}
        </p>
      )}
    </section>
  );
}
