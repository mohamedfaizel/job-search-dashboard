import { useAlertJobs } from '@jobsearch/data';
import { useTranslations } from 'next-intl';

/**
 * "Skipped by your rules · 14": jobs from your alert emails that failed a saved search's rule.
 * They wait under Hidden for 30 days; the chip opens that view. Nothing shows at 0.
 */
export function SkippedChip({ onOpen }: { onOpen: () => void }) {
  const t = useTranslations('Jobs');
  const count = useAlertJobs().data?.skipped ?? 0;
  if (count === 0) return null;
  return (
    <button
      type="button"
      onClick={onOpen}
      title={t('skippedHint')}
      className="rounded-full border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:border-slate-500"
    >
      {t('skippedChip', { count })}
    </button>
  );
}
