import { useDismissWatchSuggestion, useWatchCompany, useWatchSuggestions } from '@jobsearch/data';
import { Check, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Icon } from '../../../components/Icon';
import { InfoTip } from '../../../components/InfoTip';
import { TipButton } from '../../../components/TipButton';
import { useErrorText } from '../../../i18n/useErrorText';
import { TOOLS } from '../../add-jobs/useWarningText';

/**
 * Job posts › Suggestions: companies that came up in your job alerts 3 times or more and whose
 * career page we can read. ✓ adds the page to a saved search (0 credits); ✕ never asks again.
 */
export function WatchSuggestions() {
  const t = useTranslations('Jobs.watch');
  const errorText = useErrorText();
  const list = useWatchSuggestions();
  const watch = useWatchCompany();
  const dismiss = useDismissWatchSuggestion();
  // The last page you watched, named after it leaves the list.
  const [watched, setWatched] = useState<{ company: string; search: string } | null>(null);
  const items = list.data ?? [];
  if (items.length === 0 && !watched) return null;
  const busy = watch.isPending || dismiss.isPending;
  const error = watch.error ?? dismiss.error;
  return (
    <section
      id="watch-suggestions"
      aria-label={t('title')}
      className="space-y-2 rounded-lg border border-slate-200 bg-white p-3 text-sm"
    >
      <p className="flex items-center gap-1 font-semibold text-slate-900">
        {t('title')} <InfoTip label={t('title')} text={t('hint')} />
      </p>
      {items.length > 0 && <p className="text-xs text-slate-600">{t('intro')}</p>}
      <ul className="space-y-1.5">
        {items.map((item) => (
          <li key={item.companyId} className="flex items-center gap-2">
            <span className="min-w-0 flex-1">
              <span className="font-medium text-slate-900">{item.company}</span>{' '}
              <span className="text-xs text-slate-600">
                {t('jobs', {
                  tool: TOOLS[item.board.split(':')[0] ?? ''] ?? item.board,
                  count: item.jobs,
                })}
              </span>
            </span>
            <TipButton
              tip={t('watch', { company: item.company })}
              tone="yes"
              disabled={busy}
              onClick={() => {
                watch.mutate(item.companyId, {
                  onSuccess: (search) => {
                    setWatched({ company: item.company, search });
                  },
                });
              }}
            >
              <Icon icon={Check} />
            </TipButton>
            <TipButton
              tip={t('dismiss', { company: item.company })}
              tone="no"
              disabled={busy}
              onClick={() => {
                dismiss.mutate(item.companyId);
              }}
            >
              <Icon icon={X} />
            </TipButton>
          </li>
        ))}
      </ul>
      {watched && (
        <p role="status" className="text-xs text-emerald-700">
          {t('watched', watched)}
        </p>
      )}
      {error && (
        <p role="alert" className="text-xs text-red-700">
          {errorText(error)}
        </p>
      )}
    </section>
  );
}
