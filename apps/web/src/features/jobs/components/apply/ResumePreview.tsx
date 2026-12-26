'use client';

import type { RewritePreviewLine } from '@jobsearch/data';
import { useEditRewriteLine } from '@jobsearch/data';
import { Check, Pencil, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Icon } from '../../../../components/Icon';
import { Tip } from '../../../../components/Tip';
import { useErrorText } from '../../../../i18n/useErrorText';

/** The Markdown mark in front of a line ("# ", "## ", "- "), kept when you edit the line. */
const MARK = /^(\s*(?:[-*•]|#{1,6})\s+)/;

export const splitMark = (line: string) => {
  const mark = MARK.exec(line)?.[1] ?? '';
  return { mark, rest: line.slice(mark.length) };
};

/** Scrolls to the other half of the review: a preview line or its change. */
export function jumpTo(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

/**
 * Your new resume as it is saved for the job, shown like the PDF: changed lines are gold, and ✎
 * lets you write any line yourself (kept at once, as your own words).
 */
export function ResumePreview({ jobId, lines }: { jobId: string; lines: RewritePreviewLine[] }) {
  const t = useTranslations('Jobs.rewrite');
  const errorText = useErrorText();
  const edit = useEditRewriteLine(jobId);
  const [editing, setEditing] = useState<number | null>(null);
  const [draft, setDraft] = useState('');
  // Your name: the first top-level heading.
  const nameLine = lines.find((l) => /^\s*#\s/.test(l.text))?.line;

  return (
    <div className="space-y-1.5">
      <p className="text-xs text-slate-600">
        <b className="text-slate-900">{t('preview')}</b> · {t('previewHint')}
      </p>
      <article
        aria-label={t('preview')}
        className="rounded-lg border border-slate-200 bg-slate-50 px-5 py-4 font-serif text-[13px] leading-relaxed text-slate-900"
      >
        {lines.map((line) => {
          if (!line.text.trim()) return null;
          const { mark, rest } = splitMark(line.text);
          const plain = rest.replace(/\*\*/g, '');
          if (editing === line.line) {
            return (
              <div
                key={line.line}
                className="my-1 rounded-md border-2 border-amber-400 bg-white p-2 font-sans"
              >
                <textarea
                  aria-label={t('editLabel', { line: line.line })}
                  rows={2}
                  value={draft}
                  onChange={(e) => {
                    setDraft(e.target.value);
                  }}
                  className="w-full resize-y text-sm outline-none"
                />
                <div className="flex items-center justify-end gap-1.5">
                  <span className="mr-auto text-xs text-slate-500">{t('editingByHand')}</span>
                  <Tip text={t('keepEdit')}>
                    <button
                      type="button"
                      disabled={!draft.trim() || edit.isPending}
                      onClick={() => {
                        edit.mutate(
                          { line: line.line, text: `${mark}${draft.trim()}` },
                          {
                            onSuccess: () => {
                              setEditing(null);
                            },
                          },
                        );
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
                {edit.isError && (
                  <p role="alert" className="text-xs text-red-700">
                    {errorText(edit.error)}
                  </p>
                )}
              </div>
            );
          }
          const text = line.changed ? (
            <button
              type="button"
              onClick={() => {
                jumpTo(`change-${String(line.line)}`);
              }}
              className="rounded-sm bg-amber-100 px-0.5 text-left"
            >
              {plain}
            </button>
          ) : (
            plain
          );
          const pen = (
            <Tip text={t('editHint')}>
              <button
                type="button"
                aria-label={t('editLabel', { line: line.line })}
                onClick={() => {
                  setEditing(line.line);
                  setDraft(rest);
                }}
                className={`ml-1 inline-flex align-middle text-amber-700 ${
                  line.changed ? '' : 'opacity-0 group-hover:opacity-100 focus:opacity-100'
                }`}
              >
                <Icon icon={Pencil} size="xs" />
              </button>
            </Tip>
          );
          const level = /^#+/.exec(mark.trim())?.[0].length ?? 0;
          const id = `preview-${String(line.line)}`;
          if (line.line === nameLine) {
            return (
              <h5 key={line.line} id={id} className="group font-sans text-lg font-bold">
                {text}
                {pen}
              </h5>
            );
          }
          if (level > 0 && level <= 2) {
            return (
              <h6
                key={line.line}
                id={id}
                className="group mt-3 mb-1 border-b border-amber-400 pb-0.5 font-sans text-[11px] font-bold tracking-wider uppercase"
              >
                {text}
                {pen}
              </h6>
            );
          }
          if (level > 2) {
            return (
              <p key={line.line} id={id} className="group mt-2 font-sans font-semibold">
                {text}
                {pen}
              </p>
            );
          }
          if (mark.trim()) {
            return (
              <p key={line.line} id={id} className="group relative pl-4">
                <span aria-hidden="true" className="absolute left-1">
                  •
                </span>
                {text}
                {pen}
              </p>
            );
          }
          return (
            <p key={line.line} id={id} className="group">
              {text}
              {pen}
            </p>
          );
        })}
      </article>
    </div>
  );
}
