import type { SourceCount } from '@jobsearch/data';
import { useTranslations } from 'next-intl';

/** After a run across many sources: what each one found, or why it was skipped. */
export function SourceCounts({ counts }: { counts: SourceCount[] }) {
  const t = useTranslations('AddJobs.sync');
  const errors = useTranslations('Errors');
  const reason = (code: string) => (errors.has(code) ? errors(code) : code);
  return (
    <ul className="space-y-0.5 text-xs">
      {counts.map((count) => (
        <li key={count.source}>
          <span className="font-semibold">{t(`sources.${count.source}.name`)}</span>:{' '}
          {count.skipped
            ? t('sourceSkipped', { reason: reason(count.skipped) })
            : t('sourceCount', { fetched: count.fetched, created: count.created })}
        </li>
      ))}
    </ul>
  );
}
