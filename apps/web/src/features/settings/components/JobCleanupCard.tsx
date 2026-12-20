import type { JobCleanup } from '@jobsearch/data';
import { useJobCleanup, useSetJobCleanup } from '@jobsearch/data';
import { useFormatter, useTranslations } from 'next-intl';
import { GuideTip } from '../../../components/GuideTip';
import { InfoTip } from '../../../components/InfoTip';
import { Tip } from '../../../components/Tip';
import { useErrorText } from '../../../i18n/useErrorText';

/** The choices, as the server accepts them. Null is Off (untouched) or Never (skipped). */
const DAYS: (number | null)[] = [null, 3, 7, 14, 30];
const SKIPPED_DAYS: (number | null)[] = [30, 60, 90, null];
const KEPT = ['saved', 'applied', 'queue', 'people', 'manual'] as const;

/**
 * Settings › Account › Job clean-up: how long untouched job ads and skipped jobs stay on your
 * list, what is always kept, and what tonight's run would remove.
 */
export function JobCleanupCard() {
  const t = useTranslations('Settings.account.cleanup');
  const errorText = useErrorText();
  const format = useFormatter();
  const cleanup = useJobCleanup();
  const save = useSetJobCleanup();
  if (!cleanup.data) return null;
  const data = cleanup.data;

  const choose = (change: Partial<Pick<JobCleanup, 'days' | 'skippedDays'>>) => {
    save.mutate({ days: data.days, skippedDays: data.skippedDays, ...change });
  };

  return (
    <section aria-labelledby="job-cleanup-title" className="space-y-1.5 py-2">
      <div className="flex min-h-9 items-center gap-1.5">
        <h2 id="job-cleanup-title" className="text-sm font-semibold text-slate-900">
          {t('title')}
        </h2>
        <InfoTip label={t('title')} text={t('intro')} />
        <GuideTip id="jobCleanup" />
      </div>
      <Choices
        label={t('days')}
        values={DAYS}
        current={data.days}
        name={(value) => (value === null ? t('off') : t('daysValue', { count: value }))}
        tip={(value) => (value === null ? t('offTip') : t('daysTip', { count: value }))}
        disabled={save.isPending}
        onChoose={(days) => {
          choose({ days });
        }}
      />
      <Choices
        label={t('skipped')}
        values={SKIPPED_DAYS}
        current={data.skippedDays}
        name={(value) => (value === null ? t('never') : t('daysValue', { count: value }))}
        tip={(value) => (value === null ? t('neverTip') : t('skippedTip', { count: value }))}
        disabled={save.isPending}
        onChoose={(skippedDays) => {
          choose({ skippedDays });
        }}
      />
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <span className="text-slate-600">{t('kept')}</span>
        {KEPT.map((kind) => (
          <Tip text={t('keptTip')} key={kind}>
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-amber-900">
              {t(`keep.${kind}`)}
            </span>
          </Tip>
        ))}
      </div>
      <p className="text-xs text-slate-700">{previewText(data, t)}</p>
      <p className="text-xs text-slate-600">
        {data.lastRunAt
          ? t('last', {
              when: format.dateTime(new Date(data.lastRunAt), {
                day: 'numeric',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit',
              }),
              count: data.lastRemoved ?? 0,
            })
          : t('lastNone')}
      </p>
      {save.isError && (
        <p role="alert" className="text-sm text-red-700">
          {errorText(save.error)}
        </p>
      )}
    </section>
  );
}

/** What the next run would do. Until the bell has warned you, untouched jobs only wait. */
function previewText(
  data: JobCleanup,
  t: ReturnType<typeof useTranslations<'Settings.account.cleanup'>>,
): string {
  if (data.days === null && data.skippedDays === null) return t('previewOff');
  if (data.dueTonight === 0) return t('previewNone');
  if (data.days !== null && data.waitsForWarning) {
    return t('previewWarn', { count: data.dueTonight });
  }
  return t('preview', { count: data.dueTonight });
}

/** One row of day buttons; the chosen one is black. */
function Choices({
  label,
  values,
  current,
  name,
  tip,
  disabled,
  onChoose,
}: {
  label: string;
  values: (number | null)[];
  current: number | null;
  name: (value: number | null) => string;
  tip: (value: number | null) => string;
  disabled: boolean;
  onChoose: (value: number | null) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-1.5">
      <span className="min-w-44 text-xs text-slate-700">{label}</span>
      {values.map((value) => (
        <Tip text={tip(value)} key={String(value)}>
          <button
            type="button"
            aria-pressed={current === value}
            disabled={disabled}
            onClick={() => {
              if (current !== value) onChoose(value);
            }}
            className="rounded-full border border-slate-300 bg-white px-3 py-0.5 text-xs text-slate-700 disabled:opacity-60 aria-pressed:border-slate-900 aria-pressed:bg-slate-900 aria-pressed:text-amber-300"
          >
            {name(value)}
          </button>
        </Tip>
      ))}
    </div>
  );
}
