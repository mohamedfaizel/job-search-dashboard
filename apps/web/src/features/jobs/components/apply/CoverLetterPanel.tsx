'use client';

import type { Job, JobInsights } from '@jobsearch/data';
import { useSaveCoverLetter, useWriteCoverLetter } from '@jobsearch/data';
import { Check, Copy, Download, Pencil, Sparkles, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Icon } from '../../../../components/Icon';
import { Tip } from '../../../../components/Tip';
import { useErrorText } from '../../../../i18n/useErrorText';
import { kitPdfUrls, saveFiles } from '../../../../lib/kit-downloads';
import { copyText } from './copy';
import { QUIET, SPINNER } from './styles';

const DARK =
  'inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 text-sm font-semibold text-amber-300 hover:bg-slate-800 disabled:opacity-50';

/**
 * The cover letter, opened under its card: read it like a page, change any paragraph with ✎
 * (saved by itself), download, copy for a form box, or write it again. Not written yet: one
 * button writes it with your AI key.
 */
export function CoverLetterPanel({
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
  const save = useSaveCoverLetter();
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState<number | null>(null);
  const [draft, setDraft] = useState('');
  const letter = insights.jobResume?.coverLetter.trim() ?? '';
  const paragraphs = letter ? letter.split(/\n\s*\n/) : [];
  const error = write.error ?? save.error;

  const writeButton = (label: string, tone: string) => (
    <Tip text={t('coverWriteHint')}>
      <button
        type="button"
        className={tone}
        disabled={write.isPending}
        onClick={() => {
          write.mutate(job.id);
        }}
      >
        {write.isPending ? SPINNER : <Icon icon={Sparkles} size="xs" />}
        {write.isPending ? t('coverWriting') : label}
      </button>
    </Tip>
  );

  if (!letter) {
    return (
      <div className="space-y-2">
        <h3 className="font-semibold text-slate-900">{t('coverTitle')}</h3>
        <p className="text-slate-600">{t('coverNotYet')}</p>
        {hasKey ? (
          writeButton(t('coverWriteNow'), DARK)
        ) : (
          <p className="text-xs text-slate-600">{t('coverNoKey')}</p>
        )}
        {error && (
          <p role="alert" className="text-xs text-red-700">
            {errorText(error)}
          </p>
        )}
      </div>
    );
  }

  const keep = (i: number) => {
    const next = paragraphs.map((p, n) => (n === i ? draft.trim() : p)).filter(Boolean);
    save.mutate(
      { jobId: job.id, coverLetter: next.join('\n\n') },
      {
        onSuccess: () => {
          setEditing(null);
        },
      },
    );
  };

  return (
    <div className="space-y-2">
      <h3 className="font-semibold text-slate-900">
        {t('coverTitle')} <span className="font-normal text-slate-600">· {t('coverInDesign')}</span>
      </h3>
      <div className="grid gap-3 lg:grid-cols-[1.6fr_1fr]">
        <article
          aria-label={t('coverPage')}
          className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 px-5 py-4 font-serif text-[13px] leading-relaxed text-slate-900"
        >
          {paragraphs.map((p, i) =>
            editing === i ? (
              <div key={i} className="rounded-md border-2 border-amber-400 bg-white p-2 font-sans">
                <textarea
                  aria-label={t('coverParagraph', { n: i + 1 })}
                  rows={4}
                  value={draft}
                  onChange={(e) => {
                    setDraft(e.target.value);
                  }}
                  className="w-full resize-y text-sm outline-none"
                />
                <div className="flex justify-end gap-1.5">
                  <Tip text={t('keepEdit')}>
                    <button
                      type="button"
                      disabled={!draft.trim() || save.isPending}
                      onClick={() => {
                        keep(i);
                      }}
                      className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-700 text-white disabled:opacity-50"
                    >
                      <Icon icon={Check} />
                    </button>
                  </Tip>
                  <Tip text={t('cancelEdit')}>
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(null);
                      }}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-red-200 bg-white text-red-700"
                    >
                      <Icon icon={X} />
                    </button>
                  </Tip>
                </div>
              </div>
            ) : (
              <p key={i} className="group whitespace-pre-wrap">
                {p}
                <Tip text={t('editParagraph')}>
                  <button
                    type="button"
                    aria-label={t('coverParagraphEdit', { n: i + 1 })}
                    onClick={() => {
                      setEditing(i);
                      setDraft(p);
                    }}
                    className="ml-1 inline-flex align-middle text-amber-700 opacity-60 group-hover:opacity-100"
                  >
                    <Icon icon={Pencil} size="xs" />
                  </button>
                </Tip>
              </p>
            ),
          )}
        </article>
        <div className="space-y-2">
          <p className="text-xs text-slate-600">{t('coverEditHint')}</p>
          <Tip text={t('coverDownloadHint')}>
            <button
              type="button"
              className={`${DARK} w-full`}
              disabled={saving}
              onClick={() => {
                setSaving(true);
                void saveFiles([kitPdfUrls(job.id).cover]).finally(() => {
                  setSaving(false);
                });
              }}
            >
              {saving ? SPINNER : <Icon icon={Download} />}
              {t('coverPdf')}
            </button>
          </Tip>
          <Tip text={t('coverCopyHint')}>
            <button
              type="button"
              className={`${QUIET} w-full`}
              onClick={() => {
                void copyText(letter).then(setCopied);
              }}
            >
              <Icon icon={Copy} size="xs" />
              {copied ? t('copied') : t('coverCopy')}
            </button>
          </Tip>
          {hasKey && writeButton(t('coverAgain'), `${QUIET} w-full`)}
          {error && (
            <p role="alert" className="text-xs text-red-700">
              {errorText(error)}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
