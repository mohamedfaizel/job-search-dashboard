'use client';

import type { AdminQueues, FailedJob } from '@jobsearch/data';
import { useAdminQueues, useFailedJobAction } from '@jobsearch/data';
import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { InfoTip } from '@/components/InfoTip';
import { timeAgo } from '@/components/NotificationBell';
import { TipButton } from '@/components/TipButton';
import { useErrorText } from '@/i18n/useErrorText';

const QUEUE_KEYS = ['ai', 'resume-matcher', 'sync', 'email', 'system'] as const;
const COLUMNS = ['waiting', 'running', 'delayed', 'failed'] as const;

/**
 * Admin › Queues: is background work moving? Workers alive, how long the oldest job waits, and
 * counts per queue. Given-up jobs show their type and an error code only, with ✓ Retry and
 * ✕ Remove. Counts only: never whose job it is or what is in it.
 */
export function QueuesPanel() {
  const t = useTranslations('Admin.queues');
  const errorText = useErrorText();
  const queues = useAdminQueues();

  if (queues.isPending) return <p className="text-sm text-slate-600">{t('loading')}</p>;
  if (queues.isError) {
    return (
      <p role="alert" className="text-sm text-red-700">
        {errorText(queues.error)}
      </p>
    );
  }
  const q = queues.data;

  return (
    <div className="space-y-4">
      {q.alarm && (
        <p
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"
        >
          {q.workers === 0 ? t('alarmWorkers') : t('alarmLag')}
        </p>
      )}
      <Summary q={q} />
      <section
        aria-labelledby="queues-heading"
        className="overflow-x-auto rounded-lg border border-slate-200 bg-white p-4"
      >
        <h2 id="queues-heading" className="text-base font-semibold text-slate-900">
          {t('tableHeading')}
        </h2>
        <table className="mt-2 w-full min-w-[28rem] text-sm">
          <thead>
            <tr className="text-left text-xs text-slate-600">
              <th scope="col" className="py-2 font-medium">
                {t('queue')}
              </th>
              {COLUMNS.map((column) => (
                <th key={column} scope="col" className="py-2 text-right font-medium">
                  <span className="inline-flex items-center gap-1">
                    {t(`column.${column}`)}
                    <InfoTip label={t(`column.${column}`)} text={t(`columnTip.${column}`)} />
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {q.queues.map((row) => (
              <tr key={row.queue} className="border-t border-slate-100">
                <th scope="row" className="py-2 text-left font-medium text-slate-900">
                  <span className="inline-flex items-center gap-1">
                    {queueName(row.queue, t)}
                    <InfoTip
                      label={queueName(row.queue, t)}
                      text={isKnown(row.queue) ? t(`queueTip.${row.queue}`) : row.queue}
                    />
                  </span>
                </th>
                {COLUMNS.map((column) => (
                  <td
                    key={column}
                    className={`py-2 text-right tabular-nums ${
                      column === 'failed' && row.failed > 0
                        ? 'font-semibold text-red-700'
                        : 'text-slate-800'
                    }`}
                  >
                    {column === 'failed' ? (
                      <TipText tip={t('failedCountTip')}>{row[column]}</TipText>
                    ) : (
                      row[column]
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <Failed jobs={q.failed} />
      <p className="text-xs text-slate-600">{t('note')}</p>
    </div>
  );
}

function isKnown(queue: string): queue is (typeof QUEUE_KEYS)[number] {
  return (QUEUE_KEYS as readonly string[]).includes(queue);
}

function queueName(queue: string, t: (key: string) => string): string {
  return isKnown(queue) ? t(`queueName.${queue}`) : queue;
}

function Summary({ q }: { q: AdminQueues }) {
  const t = useTranslations('Admin.queues');
  const locale = useLocale();
  const stats = [
    {
      label: t('driver'),
      value: t(q.driver === 'bullmq' ? 'bullmq' : 'postgres'),
      note: t('driverNote'),
      bad: false,
    },
    {
      label: t('redis'),
      value: q.redisOk ? t('redisOk') : t('redisDown'),
      note:
        q.redisOk && q.redisMemory !== null
          ? t('redisMemory', { percent: q.redisMemory })
          : t('redisNote'),
      bad: !q.redisOk,
    },
    {
      label: t('lag'),
      value: lagText(q.lagSeconds, t),
      note: t('lagNote'),
      bad: q.lagSeconds > 5 * 60,
    },
    {
      label: t('workers'),
      value: String(q.workers),
      note: q.lastBeatAt ? t('lastBeat', { when: timeAgo(q.lastBeatAt, locale) }) : t('noBeat'),
      bad: q.workers === 0,
    },
  ];
  return (
    <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {stats.map((stat) => (
        <div
          key={stat.label}
          className={`flex flex-col gap-1 rounded-lg border bg-white p-4 ${
            stat.bad ? 'border-red-300' : 'border-slate-200'
          }`}
        >
          <dt className="text-xs text-slate-600">{stat.label}</dt>
          <dd
            className={`text-2xl font-bold tabular-nums ${stat.bad ? 'text-red-700' : 'text-slate-900'}`}
          >
            {stat.value}
          </dd>
          <dd className="text-xs text-slate-600">{stat.note}</dd>
        </div>
      ))}
    </dl>
  );
}

function lagText(seconds: number, t: (key: string, values?: { count: number }) => string) {
  if (seconds < 60) return t('seconds', { count: seconds });
  if (seconds < 3_600) return t('minutes', { count: Math.floor(seconds / 60) });
  return t('hours', { count: Math.floor(seconds / 3_600) });
}

function Failed({ jobs }: { jobs: FailedJob[] }) {
  const t = useTranslations('Admin.queues');
  const locale = useLocale();
  const errorText = useErrorText();
  const retry = useFailedJobAction('retry');
  const remove = useFailedJobAction('remove');
  const error = retry.error ?? remove.error;
  return (
    <section
      aria-labelledby="failed-heading"
      className="rounded-lg border border-slate-200 bg-white p-4"
    >
      <h2 id="failed-heading" className="text-base font-semibold text-slate-900">
        {t('failedHeading')}
      </h2>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {errorText(error)}
        </p>
      )}
      {jobs.length === 0 ? (
        <p className="mt-2 text-sm text-slate-600">{t('noFailed')}</p>
      ) : (
        <ul className="mt-2">
          {jobs.map((job) => (
            <li
              key={job.id}
              className="flex items-center gap-3 border-t border-slate-100 py-2.5 text-sm first:border-t-0"
            >
              <div className="min-w-0 flex-1">
                <b className="block truncate font-medium text-slate-900">{job.kind}</b>
                <span className="block truncate text-xs text-slate-600">
                  {queueName(job.queue, t)} · <code>{job.code}</code> · {failedReason(job.code, t)}{' '}
                  · {timeAgo(job.failedAt, locale)}
                </span>
              </div>
              <TipButton
                tip={t('retry')}
                tone="yes"
                disabled={retry.isPending || remove.isPending}
                onClick={() => {
                  retry.mutate(job.id);
                }}
              >
                ✓
              </TipButton>
              <TipButton
                tip={t('remove')}
                tone="no"
                disabled={retry.isPending || remove.isPending}
                onClick={() => {
                  remove.mutate(job.id);
                }}
              >
                ✕
              </TipButton>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** A tooltip on a plain number (the red failed count). */
function TipText({ tip, children }: { tip: string; children: ReactNode }) {
  return (
    <span title={tip} className="cursor-help underline decoration-dotted underline-offset-4">
      {children}
    </span>
  );
}

const PROVIDER_NAMES: Record<string, string> = {
  GEMINI: 'Gemini',
  OPENAI: 'OpenAI',
  ANTHROPIC: 'Claude',
};

/** A short human reason for an error code, or null when we have no words for it. */
export function failedReason(
  code: string,
  t: (key: string, values?: Record<string, string>) => string,
): string | null {
  const busy = /^(GEMINI|OPENAI|ANTHROPIC)_BUSY_(\d{3})$/.exec(code);
  if (busy) {
    const [, provider = '', status = ''] = busy;
    return t('reason.busy', { provider: PROVIDER_NAMES[provider] ?? provider, status });
  }
  const status = /^AI_ERROR_(\d{3})$/.exec(code);
  if (status) return t('reason.aiError', { status: status[1] ?? '' });
  const known: Record<string, string> = {
    AI_LIMIT: 'reason.limit',
    KEY_REFUSED: 'reason.keyRefused',
    AI_UNREACHABLE: 'reason.unreachable',
    AI_ERROR: 'reason.aiErrorPlain',
    NONE_WRITTEN: 'reason.noneWritten',
  };
  return known[code] ? t(known[code]) : null;
}
