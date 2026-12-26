import type { JobInsights, RemovedTerm, TermCheck } from '@jobsearch/data';
import {
  useAiScoreEnabled,
  useJobInsights,
  useMyApiKeys,
  useRemoveInsightTerm,
  useRestoreInsightTerm,
  useSetHaveTerm,
} from '@jobsearch/data';
import { Check, Lock, X } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { useId } from 'react';
import { FloatTip, useTip } from '../../../components/FloatTip';
import { Icon } from '../../../components/Icon';
import { Tip } from '../../../components/Tip';
import { useErrorText } from '../../../i18n/useErrorText';
import { ResumeUpload } from '../../resume/components/ResumeUpload';
import { useJobFormat } from '../useJobFormat';
import { Badge } from './Badge';
import { scoreTone } from './MatchPanel';

const CHIP =
  'inline-flex h-7 items-center gap-1 rounded-md pl-2 text-xs font-medium ring-1 ring-inset';
const CHIP_BUTTON = 'h-6 rounded px-1.5 leading-none hover:bg-black/10';
const LABEL = 'text-xs font-semibold tracking-wide text-slate-600 uppercase';

const RING_COLOR = { green: '#059669', orange: '#d97706', red: '#dc2626' } as const;

/** The score as a ring, so you see at a glance how close you are. */
export function ScoreRing({ score, size = 56 }: { score: number; size?: number }) {
  const r = 23;
  const length = 2 * Math.PI * r;
  const tone = scoreTone(score) as keyof typeof RING_COLOR;
  const t = useTranslations('Jobs.fit');
  return (
    <svg
      role="img"
      aria-label={t('ringLabel', { score })}
      width={size}
      height={size}
      viewBox="0 0 56 56"
      className="shrink-0"
    >
      <circle cx="28" cy="28" r={r} fill="none" stroke="#f1f5f9" strokeWidth="6" />
      <circle
        cx="28"
        cy="28"
        r={r}
        fill="none"
        stroke={RING_COLOR[tone]}
        strokeWidth="6"
        strokeLinecap="round"
        strokeDasharray={`${String((score / 100) * length)} ${String(length)}`}
        transform="rotate(-90 28 28)"
      />
      <text
        x="28"
        y="32.5"
        textAnchor="middle"
        fontSize="14"
        fontWeight="600"
        className="fill-slate-900"
      >
        {score}%
      </text>
    </svg>
  );
}

/**
 * A small icon button with a tooltip that shows on hover and on keyboard focus (a plain `title`
 * waits a second and never shows for keyboard users). The tooltip is also its description for
 * screen readers.
 */
function IconButton({
  label,
  tooltip,
  onClick,
  className,
  children,
}: {
  label: string;
  tooltip: string;
  onClick: () => void;
  className: string;
  children: ReactNode;
}) {
  const tipId = useId();
  const show = useTip<HTMLButtonElement>();
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-describedby={tipId}
      {...show.on}
      className={`relative ${CHIP_BUTTON} ${className}`}
    >
      <span aria-hidden="true">{children}</span>
      <FloatTip id={tipId} open={show.open} anchor={show.anchor}>
        {tooltip}
      </FloatTip>
    </button>
  );
}

/**
 * A missing skill or keyword. The ✓ (with a tooltip) says you have it: the resume just doesn't
 * name it. There is no ✕: a term you don't have simply stays here and Claude leaves it out.
 * When you have a skill it goes with, the chip says so: a fair term for Claude to add next to
 * that experience.
 */
export function MissingChip({
  term,
  relatedTo,
  onHave,
  haveHint,
}: {
  term: string;
  relatedTo: string | null;
  onHave: () => void;
  haveHint: string;
}) {
  const t = useTranslations('Jobs.fit');
  const related = relatedTo !== null;
  return (
    <span
      className={`${CHIP} pr-0.5 ${related ? 'bg-amber-50 text-amber-800 ring-amber-200' : 'bg-red-50 text-red-700 ring-red-200'}`}
    >
      {term}
      {related && <span className="font-normal">{t('relatedTo', { term: relatedTo })}</span>}
      <IconButton
        label={t('iHave', { term })}
        tooltip={haveHint}
        onClick={onHave}
        className="ml-0.5 font-semibold text-emerald-700 hover:bg-emerald-100"
      >
        <Icon icon={Check} />
      </IconButton>
    </span>
  );
}

/** A term you said you have: blue, counted as covered, with a red ✕ (tooltip) to take it back. */
export function HaveChip({
  term,
  tag,
  onUndo,
}: {
  term: string;
  /** Marks a keyword, so it can be told from a skill. */
  tag?: string | undefined;
  onUndo: () => void;
}) {
  const t = useTranslations('Jobs.fit');
  return (
    <span className={`${CHIP} bg-sky-50 pr-0.5 text-sky-800 ring-sky-200`}>
      <Icon icon={Check} size="xs" inline />
      {term}
      {tag && <span className="text-[11px] font-normal text-sky-600">{tag}</span>}
      <IconButton
        label={t('dontHave', { term })}
        tooltip={t('dontHaveHint')}
        onClick={onUndo}
        className="font-semibold text-red-600 hover:bg-red-100"
      >
        <Icon icon={X} />
      </IconButton>
    </span>
  );
}

function MissingList({
  label,
  terms,
  haveHint,
  onHave,
}: {
  label: string;
  terms: TermCheck[];
  haveHint: string;
  onHave: (term: string) => void;
}) {
  if (terms.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label={label}>
      {terms.map((t) => (
        <li key={t.term}>
          <MissingChip
            term={t.term}
            relatedTo={t.relatedTo}
            haveHint={haveHint}
            onHave={() => {
              onHave(t.term);
            }}
          />
        </li>
      ))}
    </ul>
  );
}

/** What you removed, folded away, with Undo and "all jobs" for noise that shows up everywhere. */
function RemovedTerms({
  removed,
  onRestore,
  onRemoveEverywhere,
}: {
  removed: RemovedTerm[];
  onRestore: (term: string) => void;
  onRemoveEverywhere: (term: string) => void;
}) {
  const t = useTranslations('Jobs.fit');
  if (removed.length === 0) return null;
  return (
    <details className="group text-xs text-slate-600">
      <summary className="cursor-pointer list-none">
        {t('removedSummary', { count: removed.length })} ·{' '}
        <span className="text-brand-600 group-open:hidden">{t('show')}</span>
        <span className="hidden text-brand-600 group-open:inline">{t('hide')}</span>
      </summary>
      <ul className="mt-2 flex flex-wrap gap-1.5" aria-label={t('removedLabel')}>
        {removed.map(({ term, everywhere }) => (
          <li key={term} className={`${CHIP} bg-white pr-0.5 text-slate-600 ring-slate-200`}>
            <span className="line-through">{term}</span>
            {everywhere ? (
              <span className="text-slate-400">{t('allJobsTag')}</span>
            ) : (
              <Tip text={t('removeEverywhereHint')}>
                <button
                  type="button"
                  onClick={() => {
                    onRemoveEverywhere(term);
                  }}
                  aria-label={t('removeEverywhere', { term })}
                  className={`${CHIP_BUTTON} text-slate-600 underline decoration-dotted`}
                >
                  {t('allJobs')}
                </button>
              </Tip>
            )}
            <button
              type="button"
              onClick={() => {
                onRestore(term);
              }}
              aria-label={t('putBack', { term })}
              className={`${CHIP_BUTTON} text-brand-700`}
            >
              {t('undo')}
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}

/** The parts of our score, with the same weights as Resume-Matcher's ATS score. */
function scoreParts(insights: JobInsights) {
  return [
    { key: 'keywords', weight: '40%', value: insights.keywordsCoverage },
    { key: 'skills', weight: '20%', value: insights.skillsCoverage },
    { key: 'title', weight: '15%', value: insights.titleMatch },
    { key: 'sections', weight: '15%', value: 100, alwaysFull: true },
    { key: 'dates', weight: '10%', value: 100, alwaysFull: true },
  ] as const;
}

function count(terms: TermCheck[]) {
  return `${String(terms.filter((t) => t.inResume || t.youHave).length)}/${String(terms.length)}`;
}

/** Ring, short summary and "How is this worked out?" with the weighted parts. */
function Summary({ insights }: { insights: JobInsights }) {
  const { score, skills, keywords, titleMatch } = insights;
  const t = useTranslations('Jobs.fit');
  if (score === null) return null;
  return (
    <div className="flex items-start gap-4">
      <ScoreRing score={score} />
      <div className="min-w-0 flex-1 space-y-1 pt-1 text-sm text-slate-600">
        <p>
          {skills.length > 0 && `${t('skillsCount', { count: count(skills) })} · `}
          {keywords.length > 0 && `${t('keywordsCount', { count: count(keywords) })} · `}
          {t('titleValue', { value: titleMatch === null ? t('na') : `${String(titleMatch)}%` })}
        </p>
        <details className="group">
          <summary className="cursor-pointer list-none text-brand-600 hover:text-brand-800">
            {t('howWorked')}
          </summary>
          <p className="mt-1 text-xs text-slate-600">{t('howText')}</p>
          <ul
            aria-label={t('partsLabel')}
            className="mt-1 flex flex-wrap gap-x-3 text-xs text-slate-600"
          >
            {scoreParts(insights).map((part) => {
              const label = t(`parts.${part.key}`);
              return (
                <Tip
                  text={'alwaysFull' in part ? t('alwaysFull', { label }) : undefined}
                  key={part.key}
                >
                  <li>
                    {label} {part.weight}: {part.value === null ? t('na') : `${part.value}%`}
                  </li>
                </Tip>
              );
            })}
          </ul>
        </details>
      </div>
    </div>
  );
}

/** Which language to write the resume in, and why. */
function Language({ insights }: { insights: JobInsights }) {
  const { language, languageDetected, germanRequired, germanLevelEstimated } = insights;
  const f = useJobFormat();
  const t = useTranslations('Jobs.fit');
  const level = f.germanLevel(insights);
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
      <span>
        {t('adIn')}{' '}
        <span className="font-medium text-slate-700">
          {language ? f.language(language) : t('unknown')}
        </span>
        {languageDetected && <span className="text-slate-400"> {t('detected')}</span>}
      </span>
      {germanRequired ? (
        // One tip with both reasons: a tip on the badge inside a tip on the line showed two.
        <Tip
          text={
            germanLevelEstimated
              ? `${t('germanReason')}. ${f.estimatedLevelHint}`
              : t('germanReason')
          }
        >
          <span>
            <Badge tone="orange">
              {level ? t('germanLevelRequired', { level }) : t('germanRequired')}
            </Badge>{' '}
            <span>{t('resumeGerman')}</span>
          </span>
        </Tip>
      ) : (
        <span>{t('resumeEnglish')}</span>
      )}
      {insights.hasResume && <CheckedAgainst insights={insights} />}
    </p>
  );
}

/**
 * Which of your master resumes the Fit was checked against. When the ad is in another language
 * than that resume, most of its keywords can't be found, so it says how to fix that.
 */
function CheckedAgainst({ insights }: { insights: JobInsights }) {
  const { language, checkedAgainst } = insights;
  const mismatch = language !== null && language !== checkedAgainst;
  const f = useJobFormat();
  const t = useTranslations('Jobs.fit');
  return (
    <span className="basis-full">
      {t('checkedAgainst', { language: f.language(checkedAgainst) })}
      {mismatch && t('mismatch', { language: f.language(language) })}
    </span>
  );
}

const AI_KINDS = new Set(['ANTHROPIC', 'OPENAI', 'GEMINI', 'NOVA']);

/**
 * Without an AI key, one line says the AI fit score is locked; the keyword ticks below still work
 * because they need no AI.
 */
function AiScoreLock() {
  const t = useTranslations('Jobs.fit');
  const keys = useMyApiKeys().data;
  const scoreOn = useAiScoreEnabled().data !== false;
  if (!keys || !scoreOn || keys.some((key) => AI_KINDS.has(key.kind))) return null;
  return (
    <p className="flex flex-wrap items-center gap-2 rounded-lg border border-brand-300 bg-white px-3 py-2 text-xs text-slate-700">
      <Icon icon={Lock} size="xs" className="text-amber-600" />
      <span className="flex-1">{t('aiLocked')}</span>
      <Link
        href="/settings?tab=keys"
        className="font-semibold text-amber-800 underline hover:text-amber-900"
      >
        {t('addGemini')}
      </Link>
    </p>
  );
}

/**
 * The Fit tab: skills and keywords of the job, checked against your resume text. Worked out on
 * our server with plain word matching and TF-IDF, so it is instant and free (no AI). Tick ✓ what
 * you really have before you copy the Apply kit prompt.
 */
export function InsightsPanel({ jobId }: { jobId: string }) {
  const errorText = useErrorText();
  const insights = useJobInsights(jobId);
  const remove = useRemoveInsightTerm();
  const restore = useRestoreInsightTerm();
  const have = useSetHaveTerm();
  const t = useTranslations('Jobs.fit');

  if (insights.isPending) {
    return <p className="text-sm text-slate-600">{t('reading')}</p>;
  }
  if (insights.isError) {
    return (
      <p role="alert" className="text-sm text-red-700">
        {t('readError', { error: errorText(insights.error) })}
      </p>
    );
  }

  const data = insights.data;
  const { hasResume, normalizedTitle } = data;
  const removeTerm = (term: string, everywhere = false) => {
    remove.mutate({ jobId, term, everywhere });
  };
  const setHave = (term: string, value: boolean, keyword = false) => {
    have.mutate({ jobId, term, have: value, keyword });
  };
  // Without a resume nothing is "found", so every term counts as missing.
  const isMissing = (t: TermCheck) => !t.youHave && (!hasResume || !t.inResume);
  const missingSkills = data.skills.filter(isMissing);
  const missingKeywords = data.keywords.filter(isMissing);
  const youHave = [
    ...data.skills.filter((t) => t.youHave).map((t) => ({ ...t, keyword: false })),
    ...data.keywords.filter((t) => t.youHave).map((t) => ({ ...t, keyword: true })),
  ];
  const found = hasResume ? [...data.skills, ...data.keywords].filter((t) => t.inResume) : [];
  const changeError = remove.error ?? restore.error ?? have.error;

  return (
    <section aria-label={t('sectionLabel')} className="space-y-5 text-sm">
      {hasResume ? (
        <Summary insights={data} />
      ) : (
        <div className="space-y-2 rounded-lg border-2 border-dashed border-brand-400 bg-brand-50 p-3">
          <p className="font-semibold text-slate-900">{t('uploadTitle')}</p>
          <p className="text-xs text-slate-700">{t('uploadIntro')}</p>
          <ResumeUpload fileName={null} />
        </div>
      )}
      <AiScoreLock />

      {missingSkills.length > 0 && (
        <div className="space-y-2">
          <h4 className={LABEL}>
            {hasResume ? t('skillsMissing') : t('skills')} · {missingSkills.length}
          </h4>
          <MissingList
            label={t('missingSkillsLabel')}
            terms={missingSkills}
            haveHint={t('iHaveHint')}
            onHave={(term) => {
              setHave(term, true);
            }}
          />
        </div>
      )}

      {missingKeywords.length > 0 && (
        <div className="space-y-2">
          <h4 className={LABEL}>
            {hasResume ? t('keywordsMissing') : t('keywords')} · {missingKeywords.length}
          </h4>
          <p className="text-xs text-slate-600">{t('keywordsHint')}</p>
          <MissingList
            label={t('missingKeywordsLabel')}
            terms={missingKeywords}
            haveHint={t('iHaveKeywordHint')}
            onHave={(term) => {
              setHave(term, true, true);
            }}
          />
        </div>
      )}

      {youHave.length > 0 && (
        <div className="space-y-2">
          <h4 className={LABEL}>
            {t('youHave')} · {youHave.length}
          </h4>
          <p className="text-xs text-slate-600">{t('youHaveHint')}</p>
          <ul className="flex flex-wrap gap-1.5" aria-label={t('youHave')}>
            {youHave.map((item) => (
              <li key={item.term}>
                <HaveChip
                  term={item.term}
                  tag={item.keyword ? t('keywordTag') : undefined}
                  onUndo={() => {
                    setHave(item.term, false);
                  }}
                />
              </li>
            ))}
          </ul>
        </div>
      )}

      {found.length > 0 && (
        <div className="space-y-2">
          <h4 className={LABEL}>
            {t('inResume')} · {found.length}
          </h4>
          <ul className="flex flex-wrap gap-1.5" aria-label={t('inResumeLabel')}>
            {found.map((t) => (
              <li
                key={t.term}
                className={`${CHIP} bg-emerald-50 pr-2 text-emerald-700 ring-emerald-200`}
              >
                <Icon icon={Check} size="xs" inline />
                {t.term}
              </li>
            ))}
          </ul>
        </div>
      )}

      <RemovedTerms
        removed={data.removed}
        onRestore={(term) => {
          restore.mutate({ jobId, term });
        }}
        onRemoveEverywhere={(term) => {
          removeTerm(term, true);
        }}
      />

      <div className="space-y-1 border-t border-slate-100 pt-3">
        {normalizedTitle && (
          <p className="text-xs text-slate-600">
            {t.rich('titleRead', {
              title: normalizedTitle,
              b: (chunks) => <span className="font-medium text-slate-700">{chunks}</span>,
            })}
          </p>
        )}
        <Language insights={data} />
      </div>

      {changeError && (
        <p role="alert" className="text-red-700">
          {t('changeError', { error: errorText(changeError) })}
        </p>
      )}
    </section>
  );
}
