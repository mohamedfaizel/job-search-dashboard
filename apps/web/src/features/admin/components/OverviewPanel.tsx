'use client';

import type { AdminOverview, HealthCheck } from '@jobsearch/data';
import { useAdminOverview } from '@jobsearch/data';
import { Check, CircleAlert, Minus } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { InfoTip } from '@/components/InfoTip';
import { useErrorText } from '@/i18n/useErrorText';
import { Icon } from '../../../components/Icon';
import { Tip } from '../../../components/Tip';
import { StatStrip } from './StatStrip';

const MARK = {
  OK: { sign: Check, color: 'bg-emerald-700' },
  DOWN: { sign: CircleAlert, color: 'bg-amber-700' },
  OFF: { sign: Minus, color: 'bg-slate-500' },
} as const;

/**
 * Admin › Overview: how many people use the app, imports today and this week, and whether each
 * part of the server runs. Counts only. Setup hints (.env, pnpm commands) show only here.
 */
export function OverviewPanel() {
  const t = useTranslations('Admin.overview');
  const errorText = useErrorText();
  const overview = useAdminOverview();

  if (overview.isPending) return <p className="text-sm text-slate-600">{t('loading')}</p>;
  if (overview.isError) {
    return (
      <p role="alert" className="text-sm text-red-700">
        {errorText(overview.error)}
      </p>
    );
  }
  const o = overview.data;

  return (
    <div className="space-y-4">
      <Stats overview={o} />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <section
          aria-labelledby="health-heading"
          className="rounded-lg border border-slate-200 bg-white p-4"
        >
          <div className="flex items-center gap-1.5">
            <h2 id="health-heading" className="text-base font-semibold text-slate-900">
              {t('healthHeading')}
            </h2>
            <InfoTip label={t('healthHeading')} text={t('healthNote')} />
            <span className="flex-1" />
            <button
              type="button"
              disabled={overview.isFetching}
              onClick={() => {
                void overview.refetch();
              }}
              className="min-h-8 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60"
            >
              {overview.isFetching ? t('checking') : t('checkAgain')}
            </button>
          </div>
          <ul className="mt-1">
            {o.health.map((check) => (
              <HealthRow key={check.service} check={check} />
            ))}
          </ul>
        </section>
        <Week week={o.week} />
      </div>
    </div>
  );
}

function Stats({ overview: o }: { overview: AdminOverview }) {
  const t = useTranslations('Admin.overview');
  return (
    <StatStrip
      stats={[
        {
          label: t('users'),
          value: String(o.users),
          note: t('usersNote', { count: o.newThisWeek }),
        },
        { label: t('active'), value: String(o.activeThisWeek), note: t('activeNote') },
        {
          label: t('keys'),
          value: t('keysValue', { count: o.withJobKey, total: o.users }),
          note: t('keysNote', { count: o.users - o.withJobKey }),
        },
        {
          label: t('imports'),
          value: String(o.importsToday),
          note: t('importsNote', { count: o.jobsAddedToday, removed: o.jobsRemovedLastNight }),
        },
      ]}
    />
  );
}

/** What to say about one part: running, how to fix it, or why it is off. */
function useHealthText() {
  const t = useTranslations('Admin.overview.state');
  const format = useFormatter();
  return (check: HealthCheck): string => {
    const { service, state } = check;
    if (service === 'SCHEDULER' || service === 'STILL_OPEN') {
      if (state === 'OFF') return t(check.offInEnv ? 'offEnv' : 'offLimits');
      if (service === 'STILL_OPEN') return t('nightly');
      return check.nextRunAt
        ? t('next', {
            when: format.dateTime(new Date(check.nextRunAt), {
              weekday: 'short',
              hour: '2-digit',
              minute: '2-digit',
            }),
          })
        : t('idle');
    }
    if (service === 'REDIS') return redisText(check, t);
    if (service === 'WORKERS') return t(state === 'OK' ? 'running' : 'workersDown');
    if (state === 'OK') return t(service === 'GMAIL' ? 'setUp' : 'running');
    if (service === 'DATABASE') return t('dbDown');
    if (service === 'PDF_MAKER') return t(state === 'OFF' ? 'pdfOff' : 'pdfDown');
    if (service === 'RESUME_MATCHER') return t(state === 'OFF' ? 'rmOff' : 'rmDown');
    return t('gmailOff');
  };
}

/** Redis memory above this share shows a warning: when full, new counts and jobs are refused. */
const REDIS_NEARLY_FULL = 80;

function redisText(check: HealthCheck, t: (key: string, values?: { percent: number }) => string) {
  if (check.state !== 'OK') return t('redisDown');
  const percent = check.memoryPercent;
  if (percent === null) return t('running');
  return t(percent >= REDIS_NEARLY_FULL ? 'redisFull' : 'redisMemory', { percent });
}

function HealthRow({ check }: { check: HealthCheck }) {
  const t = useTranslations('Admin.overview');
  const text = useHealthText();
  const mark = MARK[check.state];
  return (
    <li className="flex flex-wrap items-start gap-x-2.5 gap-y-0.5 border-t border-slate-100 py-1.5 text-sm first:border-t-0 sm:flex-nowrap">
      <span
        role="img"
        aria-label={t(`mark.${check.state}`)}
        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white ${mark.color}`}
      >
        <Icon icon={mark.sign} size="xs" />
      </span>
      <span className="min-w-0 flex-1 font-semibold text-slate-900 sm:w-36 sm:flex-none sm:shrink-0">
        {t(`service.${check.service}`)}
      </span>
      {/* .env names are long words: let them break on a phone. */}
      <span className="w-full min-w-0 pl-7.5 text-xs break-words text-slate-600 sm:w-auto sm:flex-1 sm:pl-0">
        {text(check)}
      </span>
    </li>
  );
}

/** Imports per day as bars, today on the right. A hidden table reads the same numbers out. */
function Week({ week }: { week: AdminOverview['week'] }) {
  const t = useTranslations('Admin.overview');
  const format = useFormatter();
  const top = Math.max(1, ...week.map((d) => d.imports));
  const dayName = (iso: string) => format.dateTime(new Date(iso), { weekday: 'short' });
  return (
    <section
      aria-labelledby="week-heading"
      className="rounded-lg border border-slate-200 bg-white p-4"
    >
      <div className="flex items-center gap-1.5">
        <h2 id="week-heading" className="text-base font-semibold text-slate-900">
          {t('weekHeading')}
        </h2>
        <InfoTip label={t('weekHeading')} text={t('weekNote')} />
      </div>
      <div aria-hidden="true" className="mt-3">
        <div className="flex h-28 items-end gap-2 border-b border-slate-200 px-1">
          {week.map((d) => (
            <Tip text={`${dayName(d.day)}: ${String(d.imports)}`} key={d.day}>
              <div className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                <span className="text-[11px] text-slate-700 tabular-nums">{d.imports}</span>
                <div
                  className="w-full max-w-10 rounded-t bg-slate-900"
                  style={{
                    height: `${String(Math.round((d.imports / top) * 100))}%`,
                    minHeight: d.imports ? 2 : 0,
                  }}
                />
              </div>
            </Tip>
          ))}
        </div>
        <div className="flex gap-2 px-1 pt-1 text-[11px] text-slate-600">
          {week.map((d) => (
            <span key={d.day} className="flex-1 text-center">
              {dayName(d.day)}
            </span>
          ))}
        </div>
      </div>
      {/* A table ignores sr-only's 1px width, so a wrapper hides it without widening a phone page. */}
      <div className="sr-only">
        <table>
          <caption>{t('weekNote')}</caption>
          <tbody>
            {week.map((d) => (
              <tr key={d.day}>
                <th scope="row">{dayName(d.day)}</th>
                <td>{d.imports}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
