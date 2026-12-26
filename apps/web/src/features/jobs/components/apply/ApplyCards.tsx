'use client';

import type { FormAnswer, Job, JobInsights } from '@jobsearch/data';
import {
  useAnswerFormQuestion,
  useJobRewrite,
  useMyApiKeys,
  useRewritePrompt,
  useRewriteResume,
  useSavedAnswers,
  useSaveRewriteReply,
  useWriteCoverLetter,
} from '@jobsearch/data';
import {
  ClipboardList,
  Copy,
  Download,
  ExternalLink,
  LoaderCircle,
  MoreHorizontal,
  Pencil,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';
import { Icon, OpensElsewhere } from '../../../../components/Icon';
import { Popover } from '../../../../components/Popover';
import { Tip } from '../../../../components/Tip';
import { useErrorText } from '../../../../i18n/useErrorText';
import { AI_KEY_KINDS } from '../../../../lib/ai-chat';
import { kitPdfUrls, saveFiles } from '../../../../lib/kit-downloads';
import { usePromptCopy } from '../../../../lib/use-prompt-copy';
import { RewriteReview } from './RewriteReview';

const CARD = 'flex min-h-36 flex-col gap-2 rounded-xl border border-slate-200 bg-white p-3.5';
const ACTION =
  'mt-auto inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 text-sm font-semibold text-amber-300 hover:bg-slate-800 disabled:opacity-50';
const QUIET =
  'inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50';
const SPINNER = <Icon icon={LoaderCircle} className="animate-spin" />;

/** Copies text; false when the browser blocked it. */
async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

interface Props {
  job: Job;
  insights: JobInsights;
  /** The short Claude in Chrome prompt for this job. */
  chromeText: string;
  onApplied: () => void;
  onApplyStarted: () => void;
}

/**
 * The Apply tab: four buttons that do the work themselves. Your resume is rewritten from your
 * master resume when you open the tab (with your AI key); the cover letter and form answers are
 * written only when you click for them.
 */
export function ApplyCards(props: Props) {
  const keys = useMyApiKeys();
  const hasKey = (keys.data ?? []).some((k) => AI_KEY_KINDS.includes(k.kind));
  const [reviewing, setReviewing] = useState(false);
  const t = useTranslations('Jobs.applyCards');
  const rewrite = useJobRewrite(props.job.id);
  const terms = [...props.insights.skills, ...props.insights.keywords].map((term) => term.term);
  return (
    <div className="space-y-3">
      <div
        className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4"
        aria-label={t('label')}
        role="group"
      >
        <CvCard
          {...props}
          hasKey={keys.isSuccess && hasKey}
          keysLoaded={keys.isSuccess}
          reviewing={reviewing}
          onReview={() => {
            setReviewing((open) => !open);
          }}
        />
        <CoverCard job={props.job} insights={props.insights} hasKey={hasKey} />
        <AnswerCard job={props.job} />
        <ApplyCard {...props} />
      </div>
      {reviewing && rewrite.data && (
        <RewriteReview
          jobId={props.job.id}
          rewrite={rewrite.data}
          title={t('jobTitle', { title: props.job.title, company: props.job.company.name })}
          terms={terms}
        />
      )}
    </div>
  );
}

function CvCard({
  job,
  insights,
  hasKey,
  keysLoaded,
  reviewing,
  onReview,
}: Props & { hasKey: boolean; keysLoaded: boolean; reviewing: boolean; onReview: () => void }) {
  const t = useTranslations('Jobs.applyCards');
  const errorText = useErrorText();
  const rewrite = useJobRewrite(job.id);
  const write = useRewriteResume(job.id);
  const [saving, setSaving] = useState(false);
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

  const changes = rewrite.data?.changes.filter((c) => c.keep).length ?? 0;
  const after = rewrite.data?.scoreAfter ?? kit?.score ?? insights.score;
  const before = rewrite.data?.scoreBefore ?? insights.score;
  const download = () => {
    setSaving(true);
    void saveFiles([kitPdfUrls(job.id).resume]).finally(() => {
      setSaving(false);
    });
  };

  let body: ReactNode;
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
      <>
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
      </>
    );
  } else if (!kit && keysLoaded && !hasKey) {
    body = <NoKeyRewrite jobId={job.id} />;
  } else {
    body = (
      <div className="flex items-end justify-between gap-2">
        <div className="min-w-0">
          {after !== null && before !== null && after > before && (
            <p className="text-xs font-semibold text-amber-700">
              {t('cvFrom', { before: Math.round(before) })}
            </p>
          )}
          {rewrite.data && (
            <Tip text={t('changesHint')}>
              <button
                type="button"
                aria-expanded={reviewing}
                onClick={onReview}
                className={`${QUIET} mt-1`}
              >
                <Icon icon={Pencil} size="xs" />
                {t('changes', { count: changes })}
              </button>
            </Tip>
          )}
        </div>
        {after !== null && (
          <span
            className="text-3xl font-bold tabular-nums text-slate-900"
            aria-label={t('scoreLabel', { score: Math.round(after) })}
          >
            {Math.round(after)}%
          </span>
        )}
      </div>
    );
  }

  return (
    <div className={CARD}>
      <h4 className="font-semibold text-slate-900">{t('cvTitle')}</h4>
      {body}
      <Tip text={kit ? t('cvDownloadHint') : t('cvNotYet')}>
        <button type="button" className={ACTION} disabled={!kit || saving} onClick={download}>
          {saving ? SPINNER : <Icon icon={Download} />}
          {t('cvDownload')}
        </button>
      </Tip>
    </div>
  );
}

/** No AI key: the rewrite prompt for your own chat, and a box for its reply. */
function NoKeyRewrite({ jobId }: { jobId: string }) {
  const t = useTranslations('Jobs.applyCards');
  const errorText = useErrorText();
  const prompt = useRewritePrompt(jobId, true);
  const save = useSaveRewriteReply(jobId);
  const copier = usePromptCopy(prompt.data);
  const [reply, setReply] = useState('');
  return (
    <div className="space-y-1.5">
      <button
        type="button"
        className={QUIET}
        disabled={!prompt.data}
        onClick={() => {
          void copier.copyNext().then((copied) => {
            if (copied.first) window.open(copier.chat.url, '_blank', 'noopener');
          });
        }}
      >
        <Icon icon={Copy} size="xs" />
        {copier.total > 1
          ? t('copyPart', { part: copier.part, total: copier.total, ai: copier.chat.name })
          : t('copyFor', { ai: copier.chat.name })}
        {copier.part === 1 && <OpensElsewhere />}
      </button>
      {prompt.isError && (
        <p role="alert" className="text-xs text-red-700">
          {errorText(prompt.error)}
        </p>
      )}
      <form
        className="space-y-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate(reply);
        }}
      >
        <textarea
          aria-label={t('pasteLabel')}
          placeholder={t('pastePlaceholder')}
          rows={2}
          value={reply}
          onChange={(e) => {
            setReply(e.target.value);
          }}
          className="w-full rounded-lg border border-slate-300 p-2 text-xs"
        />
        <button type="submit" className={QUIET} disabled={!reply.trim() || save.isPending}>
          {save.isPending ? SPINNER : <Icon icon={ClipboardList} size="xs" />}
          {t('pasteSave')}
        </button>
      </form>
      {save.isError && (
        <p role="alert" className="text-xs text-red-700">
          {errorText(save.error)}
        </p>
      )}
      <p className="text-xs text-slate-600">{t('noKeyHint')}</p>
    </div>
  );
}

function CoverCard({
  job,
  insights,
  hasKey,
}: {
  job: Job;
  insights: JobInsights;
  hasKey: boolean;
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
    <div className={CARD}>
      <h4 className="font-semibold text-slate-900">{t('coverTitle')}</h4>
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
    </div>
  );
}

function AnswerCard({ job }: { job: Job }) {
  const t = useTranslations('Jobs.applyCards');
  const errorText = useErrorText();
  const saved = useSavedAnswers();
  const ask = useAnswerFormQuestion(job.id);
  const [question, setQuestion] = useState('');
  const [answers, setAnswers] = useState<FormAnswer[]>([]);
  const [copied, setCopied] = useState<string | null>(null);
  const copyOne = (text: string, key: string) => {
    void copy(text).then((ok) => {
      setCopied(ok ? key : null);
    });
  };
  return (
    <div className={CARD}>
      <div className="flex items-baseline justify-between gap-2">
        <h4 className="font-semibold text-slate-900">{t('answerTitle')}</h4>
        <span className="text-xs text-slate-600">
          {t('answerSaved', { count: saved.data?.length ?? 0 })}
        </span>
      </div>
      <form
        className="flex flex-1 flex-col gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          ask.mutate(question, {
            onSuccess: (answer) => {
              setAnswers((list) => [answer, ...list.filter((a) => a.question !== answer.question)]);
              setQuestion('');
              copyOne(answer.answer, answer.question);
            },
          });
        }}
      >
        <textarea
          aria-label={t('answerQuestion')}
          placeholder={t('answerPlaceholder')}
          rows={2}
          value={question}
          onChange={(e) => {
            setQuestion(e.target.value);
          }}
          className="w-full rounded-lg border border-slate-300 p-2 text-xs"
        />
        <Tip text={t('answerHint')}>
          <button type="submit" className={ACTION} disabled={!question.trim() || ask.isPending}>
            {ask.isPending ? SPINNER : <Icon icon={ClipboardList} />}
            {t('answerButton')}
          </button>
        </Tip>
      </form>
      {ask.isError && (
        <p role="alert" className="text-xs text-red-700">
          {errorText(ask.error)}
        </p>
      )}
      {answers.length > 0 && (
        <ul className="space-y-1.5" aria-label={t('answersLabel')}>
          {answers.map((a) => (
            <li key={a.question} className="rounded-lg bg-slate-50 p-2 text-xs">
              <p className="font-medium text-slate-900">{a.question}</p>
              <p className="whitespace-pre-wrap text-slate-700">{a.answer}</p>
              <div className="mt-1 flex items-center gap-2">
                <button
                  type="button"
                  className={QUIET}
                  onClick={() => {
                    copyOne(a.answer, a.question);
                  }}
                >
                  <Icon icon={Copy} size="xs" />
                  {copied === a.question ? t('copied') : t('copy')}
                </button>
                <span className="text-slate-500">{t(`source.${a.source}`)}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ApplyCard({ job, chromeText, onApplied, onApplyStarted }: Props) {
  const t = useTranslations('Jobs.applyCards');
  const [note, setNote] = useState<string | null>(null);
  return (
    <div className={`${CARD} border-slate-900 bg-slate-900 text-white`}>
      <div className="flex items-center justify-between gap-2">
        <h4 className="font-semibold text-amber-300">{t('applyTitle')}</h4>
        <Popover
          align="right"
          label={
            <>
              <Icon icon={MoreHorizontal} />
              <span className="sr-only">{t('more')}</span>
            </>
          }
          buttonClass="inline-flex h-7 items-center rounded-md px-1.5 text-slate-300 hover:bg-slate-800"
          panelClass="w-64 space-y-1 text-slate-900"
        >
          <button
            type="button"
            className="block w-full rounded-md px-2 py-1.5 text-left text-sm hover:bg-slate-100"
            onClick={() => {
              void copy(chromeText).then((ok) => {
                setNote(ok ? t('chromeCopied') : t('copyFailed'));
              });
            }}
          >
            {t('chrome')}
          </button>
          <button
            type="button"
            className="block w-full rounded-md px-2 py-1.5 text-left text-sm hover:bg-slate-100"
            onClick={onApplied}
          >
            {t('applied')}
          </button>
        </Popover>
      </div>
      <p className="text-xs text-slate-300">{t('applyHint')}</p>
      {note && (
        <p role="status" className="text-xs text-amber-200">
          {note}
        </p>
      )}
      {job.url ? (
        <Tip text={t('openHint')}>
          <a
            href={job.url}
            target="_blank"
            rel="noreferrer"
            onClick={onApplyStarted}
            className="mt-auto inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-amber-400 px-3 text-sm font-semibold text-slate-900 hover:bg-amber-300"
          >
            <Icon icon={ExternalLink} />
            {t('open')}
          </a>
        </Tip>
      ) : (
        <p className="mt-auto text-xs text-slate-300">{t('noLink')}</p>
      )}
    </div>
  );
}
