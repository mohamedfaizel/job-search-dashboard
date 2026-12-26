'use client';

import type { Job, JobInsights } from '@jobsearch/data';
import {
  useJobRewrite,
  useMyApiKeys,
  useRewriteResume,
  useSavedAnswers,
  useWriteCoverLetter,
} from '@jobsearch/data';
import type { LucideIcon } from 'lucide-react';
import { ChevronDown, ChevronUp, Download, FileUser, Mail, MessageSquareText } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { MouseEvent, ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../../../../components/Icon';
import { Tip } from '../../../../components/Tip';
import { useErrorText } from '../../../../i18n/useErrorText';
import { AI_KEY_KINDS } from '../../../../lib/ai-chat';
import { kitPdfUrls, saveFiles } from '../../../../lib/kit-downloads';
import { AnswerPanel } from './AnswerPanel';
import { ApplyCard, ApplyGuide, GUIDE_SEEN_KEY } from './ApplySteps';
import { CoverLetterPanel } from './CoverLetterPanel';
import { NoKeyRewrite } from './NoKeyRewrite';
import { RewriteReview } from './RewriteReview';
import { ACTION, QUIET, SPINNER } from './styles';

/** The three cards that open a section below them. Apply only does its job. */
type Section = 'cv' | 'cover' | 'answer';

interface Props {
  job: Job;
  insights: JobInsights;
  /** The short Claude in Chrome prompt for this job. */
  chromeText: string;
  onApplyStarted: () => void;
}

/**
 * The Apply tab: four cards. A click anywhere on the CV, Cover letter or Answer a question card
 * opens its section below (one at a time); the buttons inside a card still do their own job.
 * Apply opens the posting and copies the Claude in Chrome prompt in one click. Your resume is
 * rewritten from your master resume when you open the tab (with your AI key).
 */
export function ApplyCards(props: Props) {
  const keys = useMyApiKeys();
  const hasKey = keys.isSuccess && keys.data.some((k) => AI_KEY_KINDS.includes(k.kind));
  // The CV section is open at first, so a new user sees at once what a card opens.
  const [open, setOpen] = useState<Section | null>('cv');
  const t = useTranslations('Jobs.applyCards');
  const { job, insights } = props;
  const rewrite = useJobRewrite(job.id);
  const write = useRewriteResume(job.id);
  const started = useRef(false);
  const kit = insights.jobResume;
  // Rewritten by itself when you open the tab: with your key, a master resume, and no kit yet.
  const shouldStart =
    hasKey && insights.hasResume && !kit && rewrite.isSuccess && rewrite.data === null;
  useEffect(() => {
    if (!shouldStart || started.current) return;
    started.current = true;
    write.mutate();
  }, [shouldStart, write]);

  // After the Apply click: the guide (full the first time), or why copying failed.
  const [guide, setGuide] = useState<{ copied: boolean; full: boolean } | null>(null);
  const onCopied = (copied: boolean) => {
    const full = localStorage.getItem(GUIDE_SEEN_KEY) === null;
    if (copied) localStorage.setItem(GUIDE_SEEN_KEY, '1');
    setGuide({ copied, full });
  };

  const toggle = (section: Section) => {
    setOpen((was) => (was === section ? null : section));
  };
  const terms = [...insights.skills, ...insights.keywords].map((term) => term.term);

  let cvSection: ReactNode = null;
  if (rewrite.data) {
    cvSection = (
      <RewriteReview
        jobId={job.id}
        rewrite={rewrite.data}
        title={t('jobTitle', { title: job.title, company: job.company.name })}
        terms={terms}
      />
    );
  } else if (insights.hasResume && !kit && keys.isSuccess && !hasKey) {
    cvSection = <NoKeyRewrite jobId={job.id} />;
  } else if (insights.hasResume && !write.isPending) {
    cvSection = <p className="text-slate-600">{t('cvNoChanges')}</p>;
  }

  return (
    <div className="space-y-3">
      <div
        className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4"
        aria-label={t('label')}
        role="group"
      >
        <CvCard
          job={job}
          insights={insights}
          open={open === 'cv'}
          onToggle={() => {
            toggle('cv');
          }}
          write={write}
          noKey={keys.isSuccess && !hasKey}
        />
        <CoverCard
          job={job}
          insights={insights}
          hasKey={hasKey}
          open={open === 'cover'}
          onToggle={() => {
            toggle('cover');
          }}
        />
        <AnswerCard
          open={open === 'answer'}
          onToggle={() => {
            toggle('answer');
          }}
        />
        <ApplyCard
          job={job}
          chromeText={props.chromeText}
          onApplyStarted={props.onApplyStarted}
          onCopied={onCopied}
        />
      </div>
      {guide && (
        <ApplyGuide
          copied={guide.copied}
          full={guide.full}
          onClose={() => {
            setGuide(null);
          }}
        />
      )}
      {open && (
        <section
          id={`apply-section-${open}`}
          aria-label={t(`section.${open}`)}
          className="rounded-xl border border-slate-200 p-3.5"
        >
          {open === 'cv' && cvSection}
          {open === 'cover' && <CoverLetterPanel job={job} insights={insights} hasKey={hasKey} />}
          {open === 'answer' && <AnswerPanel job={job} />}
        </section>
      )}
    </div>
  );
}

/**
 * A card that opens its section: the whole card takes the click, and the round ⌄ / ⌃ says so.
 * Clicks on a button, link or box inside the card do their own job only.
 */
function ToggleCard({
  section,
  icon,
  title,
  aside,
  open,
  onToggle,
  children,
}: {
  section: Section;
  icon: LucideIcon;
  title: string;
  /** Next to the title, before the ⌄: the CV's score. */
  aside?: ReactNode;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const t = useTranslations('Jobs.applyCards');
  const onCard = (e: MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, a, textarea, input')) return;
    onToggle();
  };
  return (
    // The ⌄ button inside is the keyboard way in; the card click is a bigger target for the mouse.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
    <div
      data-open={open}
      onClick={onCard}
      className={`relative flex min-h-36 cursor-pointer flex-col gap-2 rounded-xl border bg-white p-3.5 transition hover:-translate-y-0.5 hover:border-amber-400 hover:shadow-md ${
        open
          ? 'border-2 border-amber-400 shadow-[0_0_0_3px_rgba(253,230,138,0.45)]'
          : 'border-slate-200'
      }`}
    >
      <div className="flex items-start gap-2">
        <span className="flex h-7 w-7 flex-none items-center justify-center rounded-lg bg-slate-900 text-amber-300">
          <Icon icon={icon} />
        </span>
        <h4 className="flex-1 pt-0.5 font-semibold text-slate-900">{title}</h4>
        {aside}
        <Tip text={open ? t('hide') : t('show')}>
          <button
            type="button"
            aria-expanded={open}
            aria-controls={`apply-section-${section}`}
            onClick={onToggle}
            className={`flex h-6 w-6 flex-none items-center justify-center rounded-full border ${
              open
                ? 'border-amber-400 bg-amber-400 text-slate-900'
                : 'border-slate-300 text-slate-600 hover:border-amber-400'
            }`}
          >
            <Icon icon={open ? ChevronUp : ChevronDown} size="xs" />
          </button>
        </Tip>
      </div>
      {children}
      {open && (
        <span
          aria-hidden="true"
          className="absolute -bottom-[9px] left-1/2 h-3.5 w-3.5 -translate-x-1/2 rotate-45 border-r-2 border-b-2 border-amber-400 bg-white"
        />
      )}
    </div>
  );
}

function CvCard({
  job,
  insights,
  open,
  onToggle,
  write,
  noKey,
}: {
  job: Job;
  insights: JobInsights;
  open: boolean;
  onToggle: () => void;
  write: ReturnType<typeof useRewriteResume>;
  noKey: boolean;
}) {
  const t = useTranslations('Jobs.applyCards');
  const errorText = useErrorText();
  const rewrite = useJobRewrite(job.id);
  const [saving, setSaving] = useState(false);
  const kit = insights.jobResume;
  const changes = rewrite.data?.changes.filter((c) => c.keep).length ?? 0;
  const after = rewrite.data?.scoreAfter ?? kit?.score ?? insights.score;
  const before = rewrite.data?.scoreBefore ?? insights.score;
  const download = () => {
    setSaving(true);
    void saveFiles([kitPdfUrls(job.id).resume]).finally(() => {
      setSaving(false);
    });
  };

  let body: ReactNode = null;
  if (!insights.hasResume) {
    body = <p className="text-slate-600">{t('cvNoResume')}</p>;
  } else if (write.isPending) {
    body = (
      <p role="status" className="flex items-center gap-1.5 text-slate-700">
        {SPINNER}
        {t('cvWriting')}
      </p>
    );
  } else if (write.isError) {
    body = (
      <div className="space-y-1.5">
        <p role="alert" className="text-red-700">
          {errorText(write.error)}
        </p>
        <button
          type="button"
          className={QUIET}
          onClick={() => {
            write.mutate();
          }}
        >
          {t('tryAgain')}
        </button>
      </div>
    );
  } else if (rewrite.data) {
    body = (
      <p>
        <span className="inline-block rounded-full border border-amber-400 bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
          {t('changes', { count: changes })}
        </span>
      </p>
    );
  } else if (!kit && noKey) {
    body = <p className="text-xs text-slate-600">{t('cvNoKey')}</p>;
  }

  const score = after !== null && (
    <div className="text-right">
      <span
        className="block text-2xl leading-none font-bold text-slate-900 tabular-nums"
        aria-label={t('scoreLabel', { score: Math.round(after) })}
      >
        {Math.round(after)}%
      </span>
      {before !== null && after > before && (
        <span className="text-xs font-semibold text-amber-700">
          {t('cvFrom', { before: Math.round(before) })}
        </span>
      )}
    </div>
  );

  return (
    <ToggleCard
      section="cv"
      icon={FileUser}
      title={t('cvTitle')}
      aside={score}
      open={open}
      onToggle={onToggle}
    >
      {body}
      <Tip text={kit ? t('cvDownloadHint') : t('cvNotYet')}>
        <button type="button" className={ACTION} disabled={!kit || saving} onClick={download}>
          {saving ? SPINNER : <Icon icon={Download} />}
          {t('cvDownload')}
        </button>
      </Tip>
    </ToggleCard>
  );
}

function CoverCard({
  job,
  insights,
  hasKey,
  open,
  onToggle,
}: {
  job: Job;
  insights: JobInsights;
  hasKey: boolean;
  open: boolean;
  onToggle: () => void;
}) {
  const t = useTranslations('Jobs.applyCards');
  const errorText = useErrorText();
  const write = useWriteCoverLetter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const has = !!insights.jobResume?.coverLetter;
  const go = () => {
    setBusy(true);
    setError(null);
    const ready = has ? Promise.resolve(true) : write.mutateAsync(job.id);
    void ready
      .then(() => saveFiles([kitPdfUrls(job.id).cover]))
      .catch((e: unknown) => {
        setError(errorText(e));
      })
      .finally(() => {
        setBusy(false);
      });
  };
  return (
    <ToggleCard section="cover" icon={Mail} title={t('coverTitle')} open={open} onToggle={onToggle}>
      <p className="text-slate-600">{has ? t('coverReady') : t('coverNotYet')}</p>
      {!has && !hasKey && <p className="text-xs text-slate-600">{t('coverNoKey')}</p>}
      {error && (
        <p role="alert" className="text-xs text-red-700">
          {error}
        </p>
      )}
      <Tip text={has ? t('coverDownloadHint') : t('coverWriteHint')}>
        <button type="button" className={ACTION} disabled={busy} onClick={go}>
          {busy ? SPINNER : <Icon icon={Download} />}
          {busy && !has ? t('coverWriting') : has ? t('coverDownload') : t('coverWrite')}
        </button>
      </Tip>
    </ToggleCard>
  );
}

function AnswerCard({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const t = useTranslations('Jobs.applyCards');
  const saved = useSavedAnswers();
  return (
    <ToggleCard
      section="answer"
      icon={MessageSquareText}
      title={t('answerTitle')}
      open={open}
      onToggle={onToggle}
    >
      <p className="text-slate-600">{t('answerSaved', { count: saved.data?.length ?? 0 })}</p>
      <button
        type="button"
        className={ACTION}
        aria-expanded={open}
        onClick={() => {
          if (!open) onToggle();
        }}
      >
        <Icon icon={MessageSquareText} />
        {t('answerOpen')}
      </button>
    </ToggleCard>
  );
}
