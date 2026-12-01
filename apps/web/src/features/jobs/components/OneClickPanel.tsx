import { useChromeJobs } from '@jobsearch/data';
import { useTranslations } from 'next-intl';
import { ClaudeChromePrompt } from '../../../components/ClaudeChromePrompt';
import { InfoTip } from '../../../components/InfoTip';
import { JobHunterButton } from '../../../components/JobHunterButton';
import { useErrorText } from '../../../i18n/useErrorText';
import { rememberGetItNow } from '../../../lib/jobHunterButton';

/**
 * Job posts: alert jobs no free source had. Each has "Get it now": it opens the ad in a new tab,
 * where one press of "+ Job Hunter" adds the full ad. The app never opens these pages itself.
 */
export function OneClickPanel() {
  const t = useTranslations('Jobs.oneClick');
  const errorText = useErrorText();
  const jobs = useChromeJobs();
  const total = jobs.data?.total ?? 0;
  if (total === 0 && !jobs.error) return null;
  const list = jobs.data?.batch ?? [];

  return (
    <section
      aria-label={t('title')}
      className="space-y-2 rounded-lg border border-slate-200 bg-white p-3 text-sm"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-slate-900 px-2.5 py-0.5 text-xs font-semibold text-brand-400">
          {t('badge', { count: total })}
        </span>
        <InfoTip label={t('title')} text={t('hint')} />
      </div>
      <ClaudeChromePrompt
        jobs={list.map((job) => ({
          url: job.url,
          title: job.title,
          company: job.company,
          jobId: job.jobId,
        }))}
      />
      {list.length > 0 && (
        <ul className="divide-y divide-slate-100 rounded-md border border-slate-200">
          {list.map((job) => (
            <li key={job.jobId} className="flex flex-wrap items-center gap-2 px-2.5 py-1.5">
              <span className="min-w-0 flex-1">
                <span className="font-medium text-slate-900">{job.title}</span>
                <span className="text-slate-600"> · {job.company}</span>
              </span>
              <a
                href={job.url}
                target="_blank"
                rel="noreferrer"
                title={t('getTip')}
                onClick={() => {
                  rememberGetItNow(job.jobId);
                }}
                className="rounded-md border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                {t('get')} ↗
              </a>
            </li>
          ))}
        </ul>
      )}
      {total > list.length && (
        <p className="text-xs text-slate-600">{t('more', { count: total - list.length })}</p>
      )}
      <details className="text-xs">
        <summary className="cursor-pointer text-slate-700 underline">{t('setup')}</summary>
        <div className="mt-2">
          <JobHunterButton />
        </div>
      </details>
      {jobs.error && (
        <p role="alert" className="text-xs text-red-700">
          {errorText(jobs.error)}
        </p>
      )}
    </section>
  );
}
