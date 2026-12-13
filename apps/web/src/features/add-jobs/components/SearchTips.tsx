import type { SearchTip } from '@jobsearch/data';
import { useAnswerSearchTip, useSearchTips } from '@jobsearch/data';
import { Check, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { TipButton } from '../../../components/TipButton';
import { useErrorText } from '../../../i18n/useErrorText';

/**
 * Search tuner, on top of Saved searches: changes learnt from the jobs you hid (no AI). ✓ adds
 * the rule to Jobs I never want and every saved search; ✕ means it never asks that again.
 * Nothing shows while there is no tip.
 */
export function SearchTips() {
  const t = useTranslations('AddJobs.tips');
  const errorText = useErrorText();
  const tips = useSearchTips();
  const answer = useAnswerSearchTip();
  if (!tips.data?.length) return null;

  const question = (tip: SearchTip) =>
    tip.kind === 'FLUENT_GERMAN' ? t('german') : t('title', { word: tip.value });

  return (
    <section
      aria-labelledby="search-tips-heading"
      className="space-y-1.5 rounded-md border border-amber-300 bg-amber-50 p-2"
    >
      <h3 id="search-tips-heading" className="text-xs font-semibold text-slate-900">
        {t('heading')}
      </h3>
      <ul className="space-y-1.5">
        {tips.data.map((tip) => (
          <li
            key={`${tip.kind}:${tip.value}`}
            className="flex items-center gap-2 rounded-md bg-white px-2 py-1.5 ring-1 ring-amber-200"
          >
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-slate-900">{question(tip)}</p>
              <p className="text-xs text-slate-600">
                {t('why', { hidden: tip.hidden, total: tip.total })}
              </p>
            </div>
            <TipButton
              tip={tip.kind === 'FLUENT_GERMAN' ? t('yesGerman') : t('yes', { word: tip.value })}
              tone="yes"
              icon={Check}
              disabled={answer.isPending}
              onClick={() => {
                answer.mutate({ kind: tip.kind, value: tip.value, accept: true });
              }}
            />
            <TipButton
              tip={t('no')}
              tone="no"
              icon={X}
              disabled={answer.isPending}
              onClick={() => {
                answer.mutate({ kind: tip.kind, value: tip.value, accept: false });
              }}
            />
          </li>
        ))}
      </ul>
      {answer.error && (
        <p role="alert" className="text-xs text-red-700">
          {errorText(answer.error)}
        </p>
      )}
    </section>
  );
}
