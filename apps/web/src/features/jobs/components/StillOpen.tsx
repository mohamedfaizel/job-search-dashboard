import type { Job } from '@jobsearch/data';
import { useCheckJobStillOpen } from '@jobsearch/data';
import { TriangleAlert } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { useEffect, useRef } from 'react';
import { Icon } from '../../../components/Icon';
import { Tip } from '../../../components/Tip';
import { useErrorText } from '../../../i18n/useErrorText';

/** Opening the Apply tab checks again when the last check is older than this. */
const AUTO_CHECK_AFTER_MS = 6 * 60 * 60 * 1000;

const REASONS = [
  'LOOKS_OPEN',
  'NOT_FOUND',
  'SAYS_CLOSED',
  'REDIRECTED',
  'BLOCKED',
  'SERVER_ERROR',
  'NO_CONTENT',
  'TIMEOUT',
  'UNREACHABLE',
  'NO_LINK',
] as const;
type Reason = (typeof REASONS)[number];
const isReason = (code: string | null): code is Reason => REASONS.includes((code ?? '') as Reason);

/** Closed by JobHunter, or found closed by our still-open check. */
export function isExpired(job: Pick<Job, 'postingStatus'>): boolean {
  return job.postingStatus === 'expired' || job.postingStatus === 'closed';
}

const TONE = {
  open: 'bg-emerald-500',
  expired: 'bg-red-500',
  unsure: 'bg-amber-500',
  never: 'bg-slate-300',
} as const;

/** A 32px chip on a phone; the ::after stretches the tap area to 44px. */
export const COMPACT_CHIP =
  "relative inline-flex h-8 items-center gap-1.5 rounded-full border border-slate-300 bg-white px-2.5 text-[13px] text-slate-900 after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-[''] disabled:opacity-60";

/**
 * "Still open?" in the job popup: one small chip. The long sentence and when it was checked are
 * in its tooltip, and a click checks again. With `autoCheck` (the Apply tab is open) it checks
 * by itself when the last check is old, so you don't write a letter for a closed job.
 */
export function StillOpen({ job, autoCheck = false }: { job: Job; autoCheck?: boolean }) {
  const t = useTranslations('Jobs.stillOpen');
  const format = useFormatter();
  const errorText = useErrorText();
  const check = useCheckJobStillOpen();
  const autoChecked = useRef(false);
  const expired = isExpired(job);

  const { mutate } = check;
  useEffect(() => {
    if (!autoCheck || autoChecked.current || !job.url || expired) return;
    const age = job.checkedAt ? Date.now() - Date.parse(job.checkedAt) : Infinity;
    if (age < AUTO_CHECK_AFTER_MS) return;
    autoChecked.current = true;
    mutate(job.id);
  }, [autoCheck, expired, job.checkedAt, job.id, job.url, mutate]);

  const reason = isReason(job.checkReason) ? t(`reasons.${job.checkReason}`) : null;
  const when = job.checkedAt ? format.relativeTime(new Date(job.checkedAt), new Date()) : null;

  let tone: keyof typeof TONE = 'never';
  let text: string = t('never');
  if (expired) {
    tone = 'expired';
    text = reason && job.lastCheck === 'CLOSED' ? t('expiredBecause', { reason }) : t('expired');
  } else if (job.lastCheck === 'OPEN') {
    tone = 'open';
    text = t('open', { when: when ?? '' });
  } else if (job.lastCheck === 'UNKNOWN') {
    tone = 'unsure';
    text = reason ? t('unsure', { reason }) : t('unsureNoReason');
  }

  // "Open (checked 2 h ago)" already says when; the other sentences get it added.
  const checked =
    when && tone !== 'open' && tone !== 'never' ? ` · ${t('checkedWhen', { when })}` : '';
  const status = check.isPending ? t('checking') : `${text}${checked}`;
  const short = t(`short.${check.isPending ? 'checking' : tone}`);
  const chip = (
    <>
      <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${TONE[tone]}`} />
      <span className={expired ? 'font-medium text-red-700' : undefined}>{short}</span>
      {/* The full sentence ("Not checked yet if…"), after the short words you see. */}
      <span className="sr-only">{`: ${status}`}</span>
    </>
  );
  return (
    <>
      <span aria-live="polite" className="contents">
        {job.url ? (
          <Tip text={`${status}. ${t('checkNow')}`}>
            <button
              type="button"
              onClick={() => {
                check.mutate(job.id);
              }}
              disabled={check.isPending}
              className={COMPACT_CHIP}
            >
              {chip}
            </button>
          </Tip>
        ) : (
          <Tip text={status}>
            <span className={COMPACT_CHIP}>{chip}</span>
          </Tip>
        )}
      </span>
      {check.isError && (
        <span role="alert" className="basis-full text-sm text-red-700">
          {t('failed', { error: errorText(check.error) })}
        </span>
      )}
    </>
  );
}

/**
 * ⚠ right after a job's title when the ad is gone (page not found, says closed, or sends you
 * away). Shown in the popup, the Apply queue and the table. "The site blocks checks" gets none:
 * most big boards do that, and those jobs are usually fine.
 */
export function GoneMark({ job }: { job: Pick<Job, 'postingStatus'> }) {
  const t = useTranslations('Jobs.stillOpen');
  if (!isExpired(job)) return null;
  return (
    <Tip text={t('goneTip')}>
      <span
        role="img"
        aria-label={t('gone')}
        className="ml-1 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-red-200 bg-red-50 align-[-3px] text-red-600"
      >
        <Icon icon={TriangleAlert} size="xs" />
      </span>
    </Tip>
  );
}
