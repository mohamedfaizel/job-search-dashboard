import type { JobMatch } from '@jobsearch/data';
import { useJobMatch, useMatchJob } from '@jobsearch/data';
import { useTranslations } from 'next-intl';
import { GuideTip } from '../../../components/GuideTip';
import { Tip } from '../../../components/Tip';
import { AiRunSection } from './AiRunSection';
import { Badge } from './Badge';
import type { BadgeTone } from './Badge';

/** The same colours in the table and the popup: green is a strong fit, red a weak one. */
export function scoreTone(score: number): BadgeTone {
  if (score >= 75) return 'green';
  if (score >= 50) return 'orange';
  return 'red';
}

/** The five parts of Resume-Matcher's ATS score, with their weights. */
const PARTS = [
  { key: 'keywordMatch', name: 'keywords', weight: '40%' },
  { key: 'skillsCoverage', name: 'skills', weight: '20%' },
  { key: 'titleMatch', name: 'title', weight: '15%' },
  { key: 'sectionCompleteness', name: 'sections', weight: '15%' },
  { key: 'dateConsistency', name: 'dates', weight: '10%' },
] as const satisfies readonly { key: keyof JobMatch; name: string; weight: string }[];

const BAR: Record<BadgeTone, string> = {
  green: 'bg-emerald-500',
  orange: 'bg-orange-400',
  red: 'bg-red-500',
  gray: 'bg-slate-400',
  purple: 'bg-violet-500',
  blue: 'bg-sky-500',
  pink: 'bg-pink-500',
  flag: 'bg-flag-red',
};

/**
 * The resume match inside the job popup: a button to start one, progress while Resume-Matcher
 * works (a minute or two), and the ATS score with what to improve once it is done.
 */
export function MatchPanel({ jobId }: { jobId: string }) {
  const query = useJobMatch(jobId);
  const start = useMatchJob();
  return (
    <AiRunSection
      namespace="Jobs.match"
      titleId="match-title"
      loading={query.isPending}
      data={query.data}
      start={{
        ...start,
        mutate: () => {
          start.mutate(jobId);
        },
      }}
    >
      {(run) => <MatchResult match={run} />}
    </AiRunSection>
  );
}

function MatchResult({ match }: { match: JobMatch }) {
  const score = match.score ?? 0;
  const t = useTranslations('Jobs');
  const file = match.resumeFileName ?? t('match.yourResume');
  return (
    <div className="space-y-4">
      {match.outdated && (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
          {t('match.outdated')}
        </p>
      )}
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <p className="text-3xl font-semibold text-slate-900">
          {Math.round(score)}
          <span className="text-base font-normal text-slate-600">{t('match.outOf')}</span>
        </p>
        <Badge tone={scoreTone(score)}>
          {score >= 75 ? t('match.strong') : score >= 50 ? t('match.partial') : t('match.weak')}
        </Badge>
      </div>
      <p className="text-xs text-slate-600">
        {match.keywordMatchBefore === null
          ? t('match.scored', { file })
          : t('match.scoredBefore', { file, percent: Math.round(match.keywordMatchBefore) })}{' '}
        <GuideTip id="resumeMatch" />
      </p>

      <dl className="grid gap-2 sm:grid-cols-2">
        {PARTS.map(({ key, name, weight }) => {
          const value = match[key];
          const label = t(`fit.parts.${name}`);
          return (
            <Tip text={t(`match.hints.${name}`)} key={key}>
              <div>
                <dt className="flex justify-between text-xs text-slate-600">
                  <span>
                    {label} <span className="text-slate-400">({weight})</span>
                  </span>
                  <span className="font-medium text-slate-900">
                    {value === null ? t('fit.na') : `${String(Math.round(value))}%`}
                  </span>
                </dt>
                <dd className="mt-1 h-1.5 overflow-hidden rounded bg-slate-100">
                  {value !== null && (
                    <div
                      className={`h-full ${BAR[scoreTone(value)]}`}
                      style={{ width: `${String(Math.min(100, Math.max(0, value)))}%` }}
                    />
                  )}
                </dd>
              </div>
            </Tip>
          );
        })}
      </dl>

      <KeywordList title={t('match.missingTitle')} keywords={match.missingKeywords} tone="red" />
      <KeywordList
        title={t('match.injectableTitle')}
        keywords={match.injectableKeywords}
        tone="orange"
      />
      {match.recommendations.length > 0 && (
        <div>
          <h4 className="text-xs font-semibold text-slate-700">{t('match.improve')}</h4>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-slate-700">
            {match.recommendations.map((tip) => (
              <li key={tip}>{tip}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function KeywordList({
  title,
  keywords,
  tone,
}: {
  title: string;
  keywords: string[];
  tone: BadgeTone;
}) {
  if (keywords.length === 0) return null;
  return (
    <div>
      <h4 className="text-xs font-semibold text-slate-700">{title}</h4>
      <div className="mt-1 flex flex-wrap gap-1">
        {keywords.map((keyword) => (
          <Badge key={keyword} tone={tone}>
            {keyword}
          </Badge>
        ))}
      </div>
    </div>
  );
}
