import type { ImportSource, SourceCount } from '@jobsearch/data';
import { IMPORT_SOURCES } from '@jobsearch/data';
import { useTranslations } from 'next-intl';
import { useId } from 'react';
import { InfoTip } from '../../../components/InfoTip';
import { ChipCheckbox, GROUP_LABEL } from './Field';

interface Props {
  /** The source picked above: it is not offered again here. */
  source: ImportSource;
  value: ImportSource[];
  onChange: (sources: ImportSource[]) => void;
}

/**
 * "Also look in": more places the same search reads in one run, each a tick chip. Doubles
 * found on two boards are saved once. Only JobHunter costs credits.
 */
export function ExtraSources({ source, value, onChange }: Props) {
  const t = useTranslations('AddJobs.sync');
  const labelId = useId();
  const others = IMPORT_SOURCES.filter((other) => other !== source);
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="inline-flex items-center gap-1">
        <span id={labelId} className={GROUP_LABEL}>
          {t('alsoLookIn')}
        </span>
        <InfoTip label={t('alsoLookIn')} text={t('alsoLookInHint')} />
      </span>
      <div role="group" aria-labelledby={labelId} className="flex flex-wrap gap-1.5">
        {others.map((other) => (
          <ChipCheckbox
            key={other}
            label={t(`sources.${other}.name`)}
            checked={value.includes(other)}
            onChange={() => {
              onChange(
                value.includes(other) ? value.filter((v) => v !== other) : [...value, other],
              );
            }}
          />
        ))}
      </div>
      {value.includes('JOBHUNTER') && source !== 'JOBHUNTER' && (
        <p className="basis-full text-xs text-slate-600">{t('alsoLookInCredits')}</p>
      )}
    </div>
  );
}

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
