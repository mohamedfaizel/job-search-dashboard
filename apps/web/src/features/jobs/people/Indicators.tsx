import type { FreshnessLevel, IndicatorLevel, JobContact } from '@jobsearch/data';
import { useTranslations } from 'next-intl';
import { Hint } from '../../../components/Hint';

const FILLED: Record<IndicatorLevel, number> = { HIGH: 3, MEDIUM: 2, LOW: 1 };

/** Role relevance: three bars, like signal strength. */
export function RoleBars({ level }: { level: IndicatorLevel }) {
  return (
    <span aria-hidden className="inline-flex h-3.5 items-end gap-0.5">
      {[1, 2, 3].map((n) => (
        <span
          key={n}
          className={`w-1 rounded-sm ${n <= FILLED[level] ? 'bg-slate-900' : 'bg-slate-200'}`}
          style={{ height: `${n * 4 + 2}px` }}
        />
      ))}
    </span>
  );
}

/** Evidence confidence: three dots, gold when filled (German flag colours). */
function EvidenceDots({ level }: { level: IndicatorLevel }) {
  return (
    <span aria-hidden className="inline-flex items-center gap-0.5">
      {[1, 2, 3].map((n) => (
        <span
          key={n}
          className={`h-2 w-2 rounded-full ${n <= FILLED[level] ? 'bg-amber-400 ring-1 ring-amber-500' : 'bg-slate-200'}`}
        />
      ))}
    </span>
  );
}

const CLOCK: Record<FreshnessLevel, string> = {
  FRESH: 'text-emerald-700',
  AGING: 'text-amber-700',
  OLD: 'text-red-700',
};

/** Evidence freshness: a small clock and the age of the newest proof. */
function FreshnessClock({ level, days }: { level: FreshnessLevel; days: number }) {
  const t = useTranslations('Jobs.people.indicators');
  return (
    <span className={`inline-flex items-center gap-1 text-xs ${CLOCK[level]}`}>
      <svg
        aria-hidden
        viewBox="0 0 16 16"
        className="h-3.5 w-3.5 fill-none stroke-current stroke-[1.6]"
      >
        <circle cx="8" cy="8" r="6.2" />
        <path d="M8 4.5V8l2.3 1.6" strokeLinecap="round" />
      </svg>
      {t('days', { count: days })}
    </span>
  );
}

/**
 * The three separate indicators of a person. They are never added up into one score: each
 * answers its own question, and each says it in words for screen readers and on hover.
 */
export function Indicators({ contact }: { contact: JobContact }) {
  const t = useTranslations('Jobs.people.indicators');
  const role = t(`role.${contact.roleRelevance}`);
  const evidence = t(`evidence.${contact.evidenceConfidence}`);
  const fresh = t(`fresh.${contact.freshness}`, { count: contact.freshnessDays });
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
      <Hint tip={`${t('roleName')}: ${role}`}>
        <span className="inline-flex items-center gap-1.5">
          <RoleBars level={contact.roleRelevance} />
          <span>{t('roleShort')}</span>
        </span>
      </Hint>
      <Hint tip={`${t('evidenceName')}: ${evidence}`}>
        <span className="inline-flex items-center gap-1.5">
          <EvidenceDots level={contact.evidenceConfidence} />
          <span>{t('evidenceShort', { count: contact.evidence.length })}</span>
        </span>
      </Hint>
      <Hint tip={`${t('freshName')}: ${fresh}`}>
        <FreshnessClock level={contact.freshness} days={contact.freshnessDays} />
      </Hint>
      <span className="sr-only">
        {t('roleName')}: {role}. {t('evidenceName')}: {evidence}. {t('freshName')}: {fresh}.
      </span>
    </div>
  );
}

/** The key under the list: what each indicator means. */
export function IndicatorLegend() {
  const t = useTranslations('Jobs.people.legend');
  return (
    <dl className="grid gap-x-4 gap-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 sm:grid-cols-[auto_1fr]">
      <dt className="flex items-center gap-1.5 font-medium">
        <RoleBars level="HIGH" /> {t('role')}
      </dt>
      <dd>{t('roleText')}</dd>
      <dt className="flex items-center gap-1.5 font-medium">
        <EvidenceDots level="HIGH" /> {t('evidence')}
      </dt>
      <dd>{t('evidenceText')}</dd>
      <dt className="flex items-center gap-1.5 font-medium">
        <FreshnessClock level="FRESH" days={2} /> {t('fresh')}
      </dt>
      <dd>{t('freshText')}</dd>
    </dl>
  );
}
