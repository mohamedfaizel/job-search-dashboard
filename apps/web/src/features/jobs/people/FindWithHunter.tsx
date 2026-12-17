import { useFindWithHunter, useHunterSearchUsage, useMyApiKeys } from '@jobsearch/data';
import { Mail } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { ErrorGuide, GuideTip } from '../../../components/GuideTip';
import { Hint } from '../../../components/Hint';
import { Icon } from '../../../components/Icon';
import { useErrorText } from '../../../i18n/useErrorText';

/**
 * "Find with Hunter": Hunter.io lists people at the company with their work email, with your own
 * key. The full search asks Hunter only once, so this button is how you ask again, for example
 * right after adding the key. Without a key it says where to get one.
 */
export function FindWithHunter({ jobId }: { jobId: string }) {
  const t = useTranslations('Jobs.people.yourself');
  const tp = useTranslations('Jobs.people');
  const errorText = useErrorText();
  const keys = useMyApiKeys();
  const hasKey = keys.data?.some((key) => key.kind === 'HUNTER') === true;
  const usage = useHunterSearchUsage(hasKey);
  const find = useFindWithHunter(jobId);

  if (!hasKey) {
    return (
      <p className="text-xs text-slate-600">
        {t('hunterNoKey')} <GuideTip id="hunterKey" label={t('hunterAddKey')} />
      </p>
    );
  }
  const line = find.data?.search?.pages.find((page) => page.source === 'HUNTER');
  const used = usage.data ? usage.data.limit - usage.data.left : null;
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        <Hint tip={t('hunterTip')}>
          <button
            type="button"
            aria-label={`${t('hunter')}: ${t('hunterTip')}`}
            disabled={find.isPending}
            onClick={() => {
              find.mutate();
            }}
            className="inline-flex h-8 items-center gap-1 rounded-md bg-slate-900 px-2.5 text-xs font-semibold text-amber-300 hover:bg-slate-800 disabled:opacity-60"
          >
            <Icon icon={Mail} size="xs" inline />
            {find.isPending ? t('hunterSearching') : t('hunter')}
          </button>
        </Hint>
        {usage.data && used !== null && (
          <span className="text-xs text-slate-500">
            {t('hunterToday', { used, limit: usage.data.limit })}
          </span>
        )}
      </div>
      {find.isError && <ErrorGuide error={find.error} text={errorText(find.error)} />}
      {line && (
        <p role="status" className="text-xs text-slate-700">
          {line.skipped
            ? t('hunterSkipped', {
                why: tp.has(`skipped.${line.skipped}`)
                  ? tp(`skipped.${line.skipped}`)
                  : line.skipped,
              })
            : t('hunterFound', { count: line.found })}
        </p>
      )}
    </div>
  );
}
