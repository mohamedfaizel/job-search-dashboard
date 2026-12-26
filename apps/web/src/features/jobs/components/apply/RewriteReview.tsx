'use client';

import type { Rewrite, RewriteChange } from '@jobsearch/data';
import { useChooseRewrite } from '@jobsearch/data';
import { Check, TriangleAlert, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Icon } from '../../../../components/Icon';
import { Tip } from '../../../../components/Tip';
import { useErrorText } from '../../../../i18n/useErrorText';
import { markTerms } from './marks';

/** Strips the Markdown list mark and bold, so a line reads like it does in the PDF. */
const plainLine = (line: string) =>
  line
    .replace(/^\s*(?:[-*•]|#{1,6})\s+/, '')
    .replace(/\*\*/g, '')
    .trim();

const TICK = 'flex h-8 w-8 items-center justify-center rounded-lg border disabled:opacity-40';

/**
 * The review of "Rewrite my resume": each changed line, old next to new, with ✓ to keep it and ✕
 * to put the old line back. Words from the job ad are gold. A line the fact check stopped is
 * shown, but can't be kept.
 */
export function RewriteReview({
  jobId,
  rewrite,
  title,
  terms,
}: {
  jobId: string;
  rewrite: Rewrite;
  /** "Frontend Engineer at Example GmbH" */
  title: string;
  /** The job's skills and keywords, marked in gold. */
  terms: string[];
}) {
  const t = useTranslations('Jobs.rewrite');
  const errorText = useErrorText();
  const choose = useChooseRewrite(jobId);
  const kept = rewrite.changes.filter((c) => c.keep).length;
  const blocked = rewrite.changes.filter((c) => c.blocked).length;

  return (
    <section aria-label={t('label')} className="space-y-3 text-sm">
      <header className="space-y-2">
        <h4 className="text-[15px] font-semibold text-slate-900">
          {t('title')} <span className="font-normal text-slate-600">· {title}</span>
        </h4>
        <ul className="flex flex-wrap gap-1.5" aria-label={t('chips')}>
          <li className="rounded-full border border-slate-300 bg-white px-2.5 py-0.5 text-xs font-semibold text-slate-900">
            {t('score', { before: rewrite.scoreBefore, after: rewrite.scoreAfter })}
          </li>
          <li className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs text-emerald-800 ring-1 ring-emerald-200 ring-inset">
            {t('noNewFacts')}
          </li>
          {blocked > 0 && (
            <li className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs text-amber-900 ring-1 ring-amber-200 ring-inset">
              {t('blockedCount', { count: blocked })}
            </li>
          )}
        </ul>
      </header>

      {rewrite.changes.length === 0 ? (
        <p className="rounded-lg bg-slate-50 px-3 py-2 text-slate-700">{t('none')}</p>
      ) : (
        <ol className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {rewrite.changes.map((change) => (
            <ChangeRow
              key={change.line}
              change={change}
              terms={terms}
              busy={choose.isPending}
              onChoose={(keep) => {
                choose.mutate({ line: change.line, keep });
              }}
            />
          ))}
        </ol>
      )}

      {choose.isError && (
        <p role="alert" className="text-red-700">
          {t('chooseError', { error: errorText(choose.error) })}
        </p>
      )}

      <footer className="flex flex-wrap items-center gap-2">
        {rewrite.changes.length > 0 && (
          <>
            <Tip text={t('keepAllHint')}>
              <button
                type="button"
                disabled={choose.isPending}
                onClick={() => {
                  choose.mutate({ line: null, keep: true });
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3 font-semibold text-amber-300 hover:bg-slate-800 disabled:opacity-50"
              >
                <Icon icon={Check} />
                {t('keepAll', { count: kept })}
              </button>
            </Tip>
            <Tip text={t('undoAllHint')}>
              <button
                type="button"
                disabled={choose.isPending}
                onClick={() => {
                  choose.mutate({ line: null, keep: false });
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <Icon icon={X} />
                {t('undoAll')}
              </button>
            </Tip>
          </>
        )}
        <span className="text-slate-600">{t('unchanged', { count: rewrite.unchanged })}</span>
      </footer>
      <p className="text-xs text-slate-600">{t('locked')}</p>
    </section>
  );
}

function ChangeRow({
  change,
  terms,
  busy,
  onChoose,
}: {
  change: RewriteChange;
  terms: string[];
  busy: boolean;
  onChoose: (keep: boolean) => void;
}) {
  const t = useTranslations('Jobs.rewrite');
  const old = plainLine(change.old);
  const what = t(`action.${change.action}`);
  if (change.blocked) {
    return (
      <li className="flex items-start gap-2 bg-amber-50/60 px-3 py-2.5">
        <span className="mt-0.5 text-amber-700">
          <Icon icon={TriangleAlert} />
        </span>
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className="font-medium text-amber-900">
            {t('blocked')} {change.blocked}
          </p>
          <p className="text-slate-600">{t('blockedHint')}</p>
        </div>
      </li>
    );
  }
  return (
    <li className="grid gap-2 px-3 py-2.5 sm:grid-cols-[1fr_1fr_auto] sm:items-start">
      <p className={`text-slate-500 ${change.keep ? 'line-through decoration-slate-300' : ''}`}>
        {change.action === 'MOVE' ? t('wasLine', { line: change.line }) : old}
      </p>
      <div className="space-y-0.5">
        <p className={change.keep ? 'text-slate-900' : 'text-slate-500'}>
          {change.action === 'REWORD'
            ? markTerms(plainLine(change.text), terms)
            : change.action === 'MOVE'
              ? t('movedUp', { line: old })
              : t('cut')}
        </p>
        <p className="text-xs text-slate-600">
          {what}
          {change.why && ` · ${change.why}`}
        </p>
      </div>
      <div className="flex gap-1.5">
        <Tip text={t('keepHint')}>
          <button
            type="button"
            aria-label={t('keepLabel', { line: change.line })}
            aria-pressed={change.keep}
            disabled={busy}
            onClick={() => {
              onChoose(true);
            }}
            className={`${TICK} ${
              change.keep
                ? 'border-emerald-600 bg-emerald-600 text-white'
                : 'border-slate-300 bg-white text-emerald-700 hover:bg-emerald-50'
            }`}
          >
            <Icon icon={Check} />
          </button>
        </Tip>
        <Tip text={t('undoHint')}>
          <button
            type="button"
            aria-label={t('undoLabel', { line: change.line })}
            aria-pressed={!change.keep}
            disabled={busy}
            onClick={() => {
              onChoose(false);
            }}
            className={`${TICK} ${
              change.keep
                ? 'border-slate-300 bg-white text-red-700 hover:bg-red-50'
                : 'border-red-600 bg-red-600 text-white'
            }`}
          >
            <Icon icon={X} />
          </button>
        </Tip>
      </div>
    </li>
  );
}
