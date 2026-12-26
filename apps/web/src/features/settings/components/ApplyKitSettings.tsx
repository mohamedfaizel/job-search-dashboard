'use client';

import { kitWritesOf, useSavedSearches, useSetKitWrites } from '@jobsearch/data';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { InfoTip } from '../../../components/InfoTip';
import { useErrorText } from '../../../i18n/useErrorText';
import { SwitchRow } from './SettingRow';

/**
 * Settings › Apply kits: what Autopilot writes by itself for each job it queues. The resume is
 * always rewritten from your master resume. Form answers (on by default) and cover letters (off
 * by default; the CL button writes one when you click it) are switched here for all your saved
 * searches at once; each search's Autopilot shows the same switches.
 */
export function ApplyKitSettings() {
  const t = useTranslations('Settings.kits');
  const errorText = useErrorText();
  const searches = useSavedSearches();
  const save = useSetKitWrites();
  if (!searches.data) return null;
  const now = kitWritesOf(searches.data);
  const none = searches.data.length === 0;
  return (
    <section aria-labelledby="kit-settings-title" className="space-y-1 rounded-lg bg-white p-4">
      <div className="flex min-h-9 items-center gap-1.5">
        <h2 id="kit-settings-title" className="text-sm font-semibold text-slate-900">
          {t('title')}
        </h2>
        <InfoTip label={t('title')} text={t('intro')} />
      </div>
      <div className="flex min-h-11 items-center gap-3 py-1.5 text-sm text-slate-800">
        <span className="flex-1">{t('resume')}</span>
        <span className="text-xs text-slate-600">{t('resumeAlways')}</span>
      </div>
      <SwitchRow
        label={t('answers')}
        tip={t('answersTip')}
        checked={now.answers === true}
        disabled={none || save.isPending}
        onChange={(answers) => {
          save.mutate({ answers });
        }}
        extra={now.answers === null && !none ? <Mixed /> : undefined}
      />
      <SwitchRow
        label={t('cover')}
        tip={t('coverTip')}
        checked={now.cover === true}
        disabled={none || save.isPending}
        onChange={(cover) => {
          save.mutate({ cover });
        }}
        extra={now.cover === null && !none ? <Mixed /> : undefined}
      />
      {none && (
        <p className="text-xs text-slate-600">
          {t('noSearch')}{' '}
          <Link href="/jobs/add?setup=autopilot" className="font-medium underline">
            {t('addSearch')}
          </Link>
        </p>
      )}
      {save.isError && (
        <p role="alert" className="text-xs text-red-700">
          {errorText(save.error)}
        </p>
      )}
    </section>
  );
}

/** Some saved searches have the switch on and some off. */
function Mixed() {
  const t = useTranslations('Settings.kits');
  return <span className="text-xs text-amber-800">{t('mixed')}</span>;
}
