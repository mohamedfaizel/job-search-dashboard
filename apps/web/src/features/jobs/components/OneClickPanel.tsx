import { useChromeJobs, useDeleteJobs, useSetSkipRules, useSkipRules } from '@jobsearch/data';
import { Ban, Check, ExternalLink, X } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { ClaudeChromePrompt } from '../../../components/ClaudeChromePrompt';
import { Icon } from '../../../components/Icon';
import { InfoTip } from '../../../components/InfoTip';
import { JobHunterButton } from '../../../components/JobHunterButton';
import { Tip } from '../../../components/Tip';
import { TipButton } from '../../../components/TipButton';
import { useErrorText } from '../../../i18n/useErrorText';
import { rememberGetItNow } from '../../../lib/jobHunterButton';

/**
 * Job posts: alert jobs no free source had. Each has "Get it now": it opens the ad in a new tab,
 * where one press of "+ Job Hunter" adds the full ad. The app never opens these pages itself.
 * ✕ removes a job in one click (searches don't bring it back), then offers a skip rule.
 * "Skip title" opens the same skip-rule box any time. The box sits above the job list, so it is
 * easy to find.
 */
export function OneClickPanel() {
  const t = useTranslations('Jobs.oneClick');
  const errorText = useErrorText();
  const jobs = useChromeJobs();
  const remove = useDeleteJobs();
  const [removed, setRemoved] = useState<string | null>(null);
  const [skipOpen, setSkipOpen] = useState(false);
  const total = jobs.data?.total ?? 0;
  if (total === 0 && !jobs.error && !removed) return null;
  const list = jobs.data?.batch ?? [];
  const closeSkip = () => {
    setSkipOpen(false);
    setRemoved(null);
  };
  const skipButton = (
    <Tip text={t('skipTip')}>
      <button
        type="button"
        aria-expanded={skipOpen}
        onClick={() => {
          if (skipOpen) closeSkip();
          else setSkipOpen(true);
        }}
        className={`inline-flex shrink-0 items-center gap-1 rounded-md border border-brand-400 px-2.5 py-1 text-xs font-semibold ${
          skipOpen ? 'bg-brand-400 text-slate-900' : 'bg-brand-50 text-brand-900 hover:bg-brand-100'
        }`}
      >
        <Icon icon={Ban} size="xs" />
        {t('skip')}
      </button>
    </Tip>
  );

  return (
    <section aria-label={t('title')} className="space-y-2 text-sm">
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
        aside={skipButton}
      />
      {skipOpen && <SkipRuleOffer key={removed ?? ''} title={removed} onClose={closeSkip} />}
      {list.length > 0 && (
        <ul className="divide-y divide-slate-100 rounded-md border border-slate-200">
          {list.map((job) => (
            <li key={job.jobId} className="flex flex-wrap items-center gap-2 px-2.5 py-1.5">
              <span className="min-w-0 flex-1">
                <span className="font-medium text-slate-900">{job.title}</span>
                <span className="text-slate-600"> · {job.company}</span>
              </span>
              <Tip text={t('getTip')}>
                <a
                  href={job.url}
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => {
                    rememberGetItNow(job.jobId);
                  }}
                  className="rounded-md border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  {t('get')}
                  <Icon icon={ExternalLink} size="xs" className="ml-1" />
                </a>
              </Tip>
              <TipButton
                tip={t('remove', { title: job.title })}
                tone="no"
                disabled={remove.isPending}
                onClick={() => {
                  remove.mutate([job.jobId], {
                    onSuccess: () => {
                      setRemoved(job.title);
                      setSkipOpen(true);
                    },
                  });
                }}
              >
                <Icon icon={X} />
              </TipButton>
            </li>
          ))}
        </ul>
      )}
      {remove.isError && (
        <p role="alert" className="text-xs text-red-700">
          {errorText(remove.error)}
        </p>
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

/**
 * "Skip titles with …": adds a word to Profile › Jobs I never want, so the next alert emails
 * skip such jobs by themselves. After a ✕ it also names the job that was removed.
 */
function SkipRuleOffer({ title, onClose }: { title: string | null; onClose: () => void }) {
  const t = useTranslations('Jobs.oneClick');
  const errorText = useErrorText();
  const rules = useSkipRules();
  const save = useSetSkipRules();
  const [word, setWord] = useState('');
  const [added, setAdded] = useState<string | null>(null);
  const clean = word.trim();

  return (
    <div
      role="status"
      className="space-y-1 rounded-md border border-brand-400 bg-brand-50 p-2 text-xs"
    >
      <div className="flex items-start gap-2">
        <p className="min-w-0 flex-1 text-slate-800">
          {added
            ? t('ruleAdded', { word: added })
            : title
              ? t('removed', { title })
              : t('skipIntro')}{' '}
          {added && (
            <Link href="/profile?tab=never" className="text-brand-800 underline">
              {t('ruleEdit')}
            </Link>
          )}
        </p>
        <Tip text={t('ruleClose')}>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('ruleClose')}
            className="text-slate-500 hover:text-slate-900"
          >
            <Icon icon={X} />
          </button>
        </Tip>
      </div>
      {!added && (
        <form
          className="flex items-center gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            if (!clean || !rules.data) return;
            save.mutate(
              { words: [...rules.data.words, clean], skipGerman: rules.data.skipGerman },
              {
                onSuccess: () => {
                  setAdded(clean);
                },
              },
            );
          }}
        >
          <label className="text-slate-700" htmlFor="skip-rule-word">
            {t('ruleAsk')}
          </label>
          <input
            id="skip-rule-word"
            value={word}
            onChange={(e) => {
              setWord(e.target.value);
            }}
            maxLength={60}
            // eslint-disable-next-line jsx-a11y/no-autofocus -- opened by pressing Skip title or ✕
            autoFocus
            placeholder={t('rulePlaceholder')}
            className="h-7 min-w-0 flex-1 rounded border border-slate-300 bg-white px-2"
          />
          <Tip text={t('ruleAddHint')}>
            <button
              type="submit"
              disabled={!clean || !rules.data || save.isPending}
              aria-label={t('ruleAdd')}
              className="flex h-7 w-7 items-center justify-center rounded-md border border-emerald-300 bg-white font-bold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50"
            >
              <Icon icon={Check} />
            </button>
          </Tip>
        </form>
      )}
      {save.isError && (
        <p role="alert" className="text-red-700">
          {errorText(save.error)}
        </p>
      )}
    </div>
  );
}
