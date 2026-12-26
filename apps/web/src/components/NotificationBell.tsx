'use client';

import type { GuideId, AppNotification } from '@jobsearch/data';
import {
  useApproveKeyRequest,
  useDenyKeyRequest,
  useMarkNotificationsRead,
  useNotifications,
  useSetSchedule,
  useUndoAutopilot,
  useUndoMailAuto,
  useUndoNoReply,
} from '@jobsearch/data';
import { ArrowRight, Bell, Check, ChevronRight, Info, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useErrorText } from '../i18n/useErrorText';
import { AI_CHATS } from '../lib/ai-chat';
import { MAKER } from '../lib/maker';
import { openMessageWindow } from '../lib/message-window';
import { formatCost } from '../lib/money';
import { useDismiss } from '../lib/use-dismiss';
import { GuideActions } from './GuideTip';
import { Icon } from './Icon';
import { Tip } from './Tip';
import { TipButton } from './TipButton';
import { useToast } from './Toasts';

/**
 * Notes you can open get a gold edge and a › so they look like buttons; notes that only tell you
 * something stay plain with an ⓘ, so nobody clicks them and wonders why nothing happens.
 */
const OPEN_ROW = 'border-l-4 border-brand-400';
const OPEN_CHEVRON = 'shrink-0 text-brand-700';

/** The ⓘ in front of a note that only tells you something. */
function InfoMark() {
  const t = useTranslations('Notifications');
  return (
    <span
      role="img"
      aria-label={t('infoOnly')}
      className="mr-1.5 inline-flex align-[-2px] text-amber-600"
    >
      <Icon icon={Info} size="xs" />
    </span>
  );
}

/** A job's link: Job posts opens its popup. */
export const jobLink = (jobId: string) => `/jobs?job=${encodeURIComponent(jobId)}`;
/** Outreach notes hold only the message's id: My Jobs opens its job on the People tab. */
export const threadLink = (threadId: number) => `/jobs?thread=${threadId}`;
const OUTREACH_KINDS = new Set(['OUTREACH_FOLLOW_UP', 'OUTREACH_NO_RESPONSE']);

/** Key pool notifications: their text, and the page they open (admins' or your Settings). */
const KEY_POOL: Partial<
  Record<
    string,
    {
      text:
        | 'keyRequest'
        | 'poolLow'
        | 'keyApproved'
        | 'keyDenied'
        | 'keyEmpty'
        | 'keyLimit'
        | 'keyTakenBack'
        | 'keyWait'
        | 'jsearchLow'
        | 'jsearchLimit';
      link: string;
    }
  >
> = {
  KEY_REQUEST: { text: 'keyRequest', link: '/admin?tab=keys' },
  POOL_LOW: { text: 'poolLow', link: '/admin?tab=keys' },
  KEY_APPROVED: { text: 'keyApproved', link: '/settings' },
  KEY_DENIED: { text: 'keyDenied', link: '/settings' },
  KEY_EMPTY: { text: 'keyEmpty', link: '/settings' },
  KEY_LIMIT: { text: 'keyLimit', link: '/settings' },
  KEY_TAKEN_BACK: { text: 'keyTakenBack', link: '/settings' },
  KEY_WAIT: { text: 'keyWait', link: '/settings' },
  // JSearch: almost used up this month (`count` left), or used up.
  JSEARCH_LOW: { text: 'jsearchLow', link: '/settings' },
  JSEARCH_LIMIT: { text: 'jsearchLimit', link: '/settings' },
};

/** A saved search's Autopilot sorted new jobs: queued, hidden, left for you. */
const AUTOPILOT = 'AUTOPILOT';
/** Clear employer emails moved jobs in the tracker by themselves. */
const MAIL_AUTO = 'MAIL_AUTO';
/** Applied jobs with no news for 30 days moved to No reply by themselves (Undo). */
const NO_REPLY_AUTO = 'NO_REPLY_AUTO';
/** Follow-up emails were saved in your Gmail Drafts (searchName is the address). */
const FOLLOW_UP_DRAFTS = 'FOLLOW_UP_DRAFTS';
/** Salary and negotiation notes for a job at Offer are ready. */
const OFFER_NOTES = 'OFFER_NOTES';
/** Gmail's Drafts folder of one address. */
export const draftsLink = (email: string) =>
  `https://mail.google.com/mail/u/${encodeURIComponent(email)}/#drafts`;
/** Apply kits (Autopilot): some were written with your AI key, or none could be. */
const KITS_READY = 'KITS_READY';
/** The morning briefing: what needs you today. */
const BRIEFING = 'BRIEFING';
const KITS_FAILED = 'KITS_FAILED';
/** The Sunday weekly report: your week, the best saved search and one to pause. */
const WEEKLY_REPORT = 'WEEKLY_REPORT';
/** Jobs added from your job alert emails (Settings › Gmail). */
const ALERT_JOBS = 'ALERT_JOBS';
/** A pasted Claude in Chrome reply completed alert jobs; the 8:00 reminder that some still need it. */
const CHROME_DONE = 'CHROME_DONE';
const CHROME_REMINDER = 'CHROME_REMINDER';
const KIT_REASONS = ['NO_KEY', 'KEY_REFUSED', 'NO_RESUME', 'NONE_WRITTEN'] as const;
type KitReason = (typeof KIT_REASONS)[number];
/** The guide whose button fixes each reason (none when the AI simply didn't answer). */
const KIT_GUIDES: Partial<Record<KitReason, GuideId>> = {
  NO_KEY: 'aiKey',
  KEY_REFUSED: 'aiKey',
  NO_RESUME: 'resume',
};
const kitReason = (reason: string | null): KitReason =>
  KIT_REASONS.find((known) => known === reason) ?? 'NONE_WRITTEN';

/** "5 minutes ago", in the app's language. */
export function timeAgo(iso: string, locale: string, now = Date.now()): string {
  const seconds = Math.round((new Date(iso).getTime() - now) / 1000);
  const format = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  const steps: [Intl.RelativeTimeFormatUnit, number][] = [
    ['day', 86_400],
    ['hour', 3_600],
    ['minute', 60],
  ];
  for (const [unit, size] of steps) {
    if (Math.abs(seconds) >= size) return format.format(Math.round(seconds / size), unit);
  }
  return format.format(0, 'minute');
}

/** The notification's first line, in your language. */
function useHeadline() {
  const t = useTranslations('Notifications');
  const locale = useLocale();
  return useCallback(
    (item: AppNotification) => {
      if (item.kind === 'MESSAGE_REPLY') {
        return t('messageReply', { name: item.searchName || MAKER.name });
      }
      const pool = KEY_POOL[item.kind];
      if (pool) return t(pool.text, { name: item.searchName, count: item.count });
      if (item.kind === AUTOPILOT) {
        return t('autopilot', { search: item.searchName, count: item.count });
      }
      if (item.kind === KITS_READY) return t('kitsReady', { count: item.count });
      if (item.kind === MAIL_AUTO) return t('mailAuto', { count: item.count });
      if (item.kind === NO_REPLY_AUTO) return t('noReplyAuto', { count: item.count });
      if (item.kind === FOLLOW_UP_DRAFTS) return t('followUpDrafts', { count: item.count });
      if (item.kind === OFFER_NOTES) {
        return t('offerNotes', { company: item.jobs[0]?.company ?? '' });
      }
      if (item.kind === ALERT_JOBS) {
        return t('alertJobs', { count: item.count, mails: item.mails });
      }
      if (item.kind === CHROME_DONE) return t('chromeDone', { count: item.count });
      if (item.kind === CHROME_REMINDER) return t('chromeReminder', { count: item.count });
      if (item.kind === BRIEFING && item.briefing) {
        const b = item.briefing;
        const parts = [
          b.newJobs ? t('bNewJobs', { count: b.newJobs }) : '',
          b.kits ? t('bKits', { count: b.kits }) : '',
          b.interviews ? t('bInterviews', { count: b.interviews }) : '',
          b.followUps ? t('bFollowUps', { count: b.followUps }) : '',
          b.replies ? t('bReplies', { count: b.replies }) : '',
        ].filter(Boolean);
        return parts.length ? t('briefing', { parts: parts.join(', ') }) : t('briefingNothing');
      }
      if (item.kind === WEEKLY_REPORT && item.weekly) {
        return t('weekly', {
          applied: item.weekly.applied,
          replies: item.weekly.replies,
          good: item.weekly.goodJobs,
        });
      }
      if (item.kind === KITS_FAILED) return t('kitsFailed');
      // Outreach notes hold only the thread's id, never the person's name.
      if (item.kind === 'OUTREACH_FOLLOW_UP') return t('outreachFollowUp');
      if (item.kind === 'OUTREACH_NO_RESPONSE') return t('outreachNoResponse');
      if (item.kind === 'PEOPLE_ALLOWED') return t('peopleAllowed');
      if (item.kind === JOB_CLEANUP_SOON) return t('cleanupSoon', { count: item.count });
      if (item.kind === JOB_CLEANUP_DONE) return t('cleanupDone', { count: item.count });
      if (item.kind === QUEUE_CLOSED) return t('queueClosed', { count: item.count });
      return item.kind === 'INTERVIEW_SOON' && item.at
        ? t('interviewSoon', {
            when: new Intl.DateTimeFormat(locale, {
              weekday: 'short',
              hour: '2-digit',
              minute: '2-digit',
            }).format(new Date(item.at)),
          })
        : t('newMatches', { count: item.count, search: item.searchName });
    },
    [t, locale],
  );
}

/** A Key pool notification: one line, a link, and tick / X buttons for a token request. */
function KeyItem({ item, onOpen }: { item: AppNotification; onOpen: () => void }) {
  const t = useTranslations('Notifications');
  const locale = useLocale();
  const headline = useHeadline();
  const errorText = useErrorText();
  const approve = useApproveKeyRequest();
  const deny = useDenyKeyRequest();
  const pool = KEY_POOL[item.kind];
  const answered = approve.isSuccess || deny.isSuccess;
  const error = approve.error ?? deny.error;
  if (!pool) return null;
  return (
    <li className={`space-y-1.5 px-3 py-2.5 ${item.readAt ? '' : 'bg-brand-50'}`}>
      <div className="flex items-start gap-2">
        <p className="flex-1 text-sm text-slate-900">
          {!item.readAt && (
            <span
              aria-label={t('unread')}
              className="mr-1.5 inline-block h-2 w-2 rounded-full bg-red-600"
            />
          )}
          {headline(item)}
        </p>
        {item.kind === 'KEY_REQUEST' && item.refId !== null && !answered && (
          <div className="flex gap-1">
            <TipButton
              tip={t('approve')}
              tone="yes"
              icon={Check}
              disabled={approve.isPending || deny.isPending}
              onClick={() => {
                if (item.refId !== null) approve.mutate(item.refId);
              }}
            />
            <TipButton
              tip={t('deny')}
              tone="no"
              icon={X}
              disabled={approve.isPending || deny.isPending}
              onClick={() => {
                if (item.refId !== null) deny.mutate({ id: item.refId });
              }}
            />
          </div>
        )}
      </div>
      {item.kind === 'KEY_DENIED' && item.searchName && (
        <p className="text-xs text-slate-700">{t('keyDeniedNote', { note: item.searchName })}</p>
      )}
      {error && (
        <p role="alert" className="text-xs text-red-700">
          {errorText(error)}
        </p>
      )}
      <p className="text-xs text-slate-600">
        {item.kind === 'KEY_REQUEST' && (
          <>{answered ? t('answered') : t('keyRequestHint', { count: item.count })} · </>
        )}
        {timeAgo(item.createdAt, locale)} ·{' '}
        <Link href={pool.link} onClick={onOpen} className="text-brand-700 hover:underline">
          {pool.link.startsWith('/admin') ? t('openKeyPool') : t('openSettings')}
        </Link>
      </p>
    </li>
  );
}

/** One job of a notification, with its Fit % when it has one. */
function JobRow({
  job,
  onOpen,
  showFit,
}: {
  job: AppNotification['jobs'][number];
  onOpen: () => void;
  showFit: boolean;
}) {
  const t = useTranslations('Notifications');
  const statusText = useTranslations('Jobs.status');
  return (
    <li>
      <Link
        href={jobLink(job.id)}
        onClick={onOpen}
        className="flex items-center justify-between gap-2 rounded-md bg-white px-1.5 py-1 text-sm ring-1 ring-slate-200 hover:bg-brand-50 hover:ring-brand-400"
      >
        <span className="min-w-0 truncate">
          <b className="font-medium text-slate-900">{job.title}</b>{' '}
          <span className="text-slate-600">· {job.company}</span>
        </span>
        {job.status && (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-800 ring-1 ring-slate-200 ring-inset">
            <Icon icon={ArrowRight} size="xs" />
            {statusText(job.status)}
          </span>
        )}
        {showFit && (
          <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-emerald-800 ring-1 ring-emerald-200 ring-inset">
            {t('fit', { fit: job.fit })}
          </span>
        )}
        <Icon icon={ChevronRight} size="xs" className={OPEN_CHEVRON} />
      </Link>
    </li>
  );
}

/**
 * Something the app did by itself, with Undo: Autopilot's run (the best queued jobs), or clear
 * employer emails that moved jobs in the tracker.
 */
function AutopilotItem({ item, onOpen }: { item: AppNotification; onOpen: () => void }) {
  const t = useTranslations('Notifications');
  const locale = useLocale();
  const headline = useHeadline();
  const errorText = useErrorText();
  const undoAutopilot = useUndoAutopilot();
  const undoMail = useUndoMailAuto();
  const undoNoReply = useUndoNoReply();
  const noReply = item.kind === NO_REPLY_AUTO;
  // Both moved jobs in your tracker: each row shows the status it moved to, no Fit %.
  const mail = item.kind === MAIL_AUTO || noReply;
  const undo = noReply ? undoNoReply : item.kind === MAIL_AUTO ? undoMail : undoAutopilot;
  const undone = item.undone || undo.isSuccess;
  return (
    <li className={`space-y-1.5 px-3 py-2.5 ${item.readAt ? '' : 'bg-brand-50'}`}>
      <div className="flex items-start gap-2">
        <p className="flex-1 text-sm text-slate-900">
          {!item.readAt && (
            <span
              aria-label={t('unread')}
              className="mr-1.5 inline-block h-2 w-2 rounded-full bg-red-600"
            />
          )}
          {headline(item)}
        </p>
        {undone ? (
          <span className="shrink-0 text-xs text-slate-600">{t('undone')}</span>
        ) : (
          <button
            type="button"
            disabled={undo.isPending}
            onClick={() => {
              undo.mutate(item.id);
            }}
            className="shrink-0 rounded-md border border-slate-300 px-2 py-0.5 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {t('undo')}
          </button>
        )}
      </div>
      <p className="text-xs text-slate-600">
        {noReply
          ? t('noReplyHint')
          : mail
            ? t('mailAutoHint')
            : t('autopilotHint', { hidden: item.hidden, kept: item.kept })}{' '}
        · {timeAgo(item.createdAt, locale)}
      </p>
      {!undone && item.jobs.length > 0 && (
        <ul className="space-y-1">
          {item.jobs.map((job) => (
            <JobRow key={job.id} job={job} onOpen={onOpen} showFit={!mail} />
          ))}
        </ul>
      )}
      {undo.error && (
        <p role="alert" className="text-xs text-red-700">
          {errorText(undo.error)}
        </p>
      )}
      {!mail && !undone && item.count > 0 && (
        <Link href="/jobs" onClick={onOpen} className="text-xs text-brand-700 hover:underline">
          {t('openQueue')}
        </Link>
      )}
    </li>
  );
}

/** The weekly report: your week, its best jobs, the best saved search, and Pause for a noisy one. */
function WeeklyItem({ item, onOpen }: { item: AppNotification; onOpen: () => void }) {
  const t = useTranslations('Notifications');
  const locale = useLocale();
  const headline = useHeadline();
  const errorText = useErrorText();
  const setSchedule = useSetSchedule();
  const best = item.weekly?.best;
  const pause = item.weekly?.pause;
  return (
    <li className={`space-y-1.5 px-3 py-2.5 ${item.readAt ? '' : 'bg-brand-50'}`}>
      <p className="text-sm text-slate-900">
        {!item.readAt && (
          <span
            aria-label={t('unread')}
            className="mr-1.5 inline-block h-2 w-2 rounded-full bg-red-600"
          />
        )}
        {headline(item)}
      </p>
      <p className="text-xs text-slate-600">
        {t('weeklyHint')} · {timeAgo(item.createdAt, locale)}
      </p>
      {best && (
        <p className="text-xs text-emerald-800">
          {t('weeklyBest', { name: best.name, count: best.good })}
        </p>
      )}
      {item.weekly && item.weekly.alerts > 0 && (
        <p className="text-xs text-slate-700">{t('weeklyAlerts', { count: item.weekly.alerts })}</p>
      )}
      {item.weekly && item.weekly.tips > 0 && (
        <Link
          href="/jobs/add"
          onClick={onOpen}
          className="block text-xs text-brand-700 hover:underline"
        >
          {t('weeklyTips', { count: item.weekly.tips })}
        </Link>
      )}
      {item.jobs.length > 0 && (
        <ul className="space-y-1">
          {item.jobs.map((job) => (
            <JobRow key={job.id} job={job} onOpen={onOpen} showFit />
          ))}
        </ul>
      )}
      {pause && (
        <div className="flex items-start gap-2 rounded-md bg-amber-50 px-2 py-1.5 ring-1 ring-amber-200 ring-inset">
          <p className="flex-1 text-xs text-amber-900">
            {setSchedule.isSuccess
              ? t('weeklyPaused')
              : t('weeklyPause', { name: pause.name, count: pause.jobs, fit: item.fitMin })}
          </p>
          {!setSchedule.isSuccess && (
            <button
              type="button"
              disabled={setSchedule.isPending}
              onClick={() => {
                setSchedule.mutate({
                  id: pause.id,
                  schedule: 'OFF',
                  runAt: pause.runAt ?? '07:00',
                });
              }}
              className="shrink-0 rounded-md border border-amber-300 bg-white px-2 py-0.5 text-xs text-amber-900 hover:bg-amber-100 disabled:opacity-50"
            >
              {t('weeklyPauseButton')}
            </button>
          )}
        </div>
      )}
      {setSchedule.error && (
        <p role="alert" className="text-xs text-red-700">
          {errorText(setSchedule.error)}
        </p>
      )}
    </li>
  );
}

/** Apply kits could not be written: why, and where to fix it. */
function KitsFailedItem({ item, onOpen }: { item: AppNotification; onOpen: () => void }) {
  const t = useTranslations('Notifications');
  const locale = useLocale();
  const headline = useHeadline();
  const reason = kitReason(item.reason);
  const guide = KIT_GUIDES[reason];
  return (
    <li className={`space-y-1 px-3 py-2.5 ${item.readAt ? '' : 'bg-brand-50'}`}>
      <p className="text-sm text-slate-900">
        {!item.readAt && (
          <span
            aria-label={t('unread')}
            className="mr-1.5 inline-block h-2 w-2 rounded-full bg-red-600"
          />
        )}
        {!guide && <InfoMark />}
        {headline(item)}
      </p>
      <p className="text-xs text-slate-700">{t(`kitsReason.${reason}`)}</p>
      {/* A missing or refused key, or no resume: the button that fixes it. */}
      {guide && <GuideActions id={guide} onGo={onOpen} />}
      <p className="text-xs text-slate-600">{timeAgo(item.createdAt, locale)}</p>
    </li>
  );
}

/** The 8:00 alert summary's last lines: Claude in Chrome, and a career page to watch. */
function AlertSummaryLines({
  alerts,
  onOpen,
}: {
  alerts: NonNullable<AppNotification['alerts']>;
  onOpen: () => void;
}) {
  const t = useTranslations('Notifications');
  return (
    <>
      {alerts.chrome > 0 && (
        <p className="text-xs text-slate-700">{t('alertChrome', { count: alerts.chrome })}</p>
      )}
      {alerts.watch && (
        <p className="text-xs text-slate-700">
          {t('alertWatch', { company: alerts.watch.company, count: alerts.watch.jobs })}{' '}
          <Link
            href="/jobs#watch-suggestions"
            onClick={onOpen}
            className="text-brand-700 hover:underline"
          >
            {t('alertWatchLink')}
          </Link>
        </p>
      )}
    </>
  );
}

/** Bell notes of the nightly job clean-up. */
const JOB_CLEANUP_SOON = 'JOB_CLEANUP_SOON';
const JOB_CLEANUP_DONE = 'JOB_CLEANUP_DONE';
/** A queued job's ad closed, so it left your Apply queue (no kit is written for it). */
const QUEUE_CLOSED = 'QUEUE_CLOSED';
/** Where you change the clean-up. */
export const CLEANUP_SETTINGS = '/settings?tab=account';

/** A clean-up note: the count, and a link to its settings. */
function CleanupItem({ item, onOpen }: { item: AppNotification; onOpen: () => void }) {
  const t = useTranslations('Notifications');
  const locale = useLocale();
  const headline = useHeadline();
  return (
    <li className={`space-y-1 px-3 py-2.5 ${item.readAt ? '' : 'bg-brand-50'}`}>
      <p className="text-sm text-slate-900">
        {!item.readAt && (
          <span
            aria-label={t('unread')}
            className="mr-1.5 inline-block h-2 w-2 rounded-full bg-red-600"
          />
        )}
        {headline(item)}
      </p>
      <p className="text-xs text-slate-600">
        <Tip text={t('cleanupSettingsTip')}>
          <Link href={CLEANUP_SETTINGS} onClick={onOpen} className="text-brand-700 hover:underline">
            {t('cleanupSettings')}
          </Link>
        </Tip>{' '}
        · {timeAgo(item.createdAt, locale)}
      </p>
    </li>
  );
}

function Item({ item, onOpen }: { item: AppNotification; onOpen: () => void }) {
  const t = useTranslations('Notifications');
  const locale = useLocale();
  const headline = useHeadline();
  const interview = item.kind === 'INTERVIEW_SOON';
  const kits = item.kind === KITS_READY;
  const briefing = item.kind === BRIEFING;
  const drafts = item.kind === FOLLOW_UP_DRAFTS;
  const offer = item.kind === OFFER_NOTES;
  const alerts = [ALERT_JOBS, CHROME_DONE, CHROME_REMINDER].includes(item.kind);
  const closed = item.kind === QUEUE_CLOSED;
  if (OUTREACH_KINDS.has(item.kind) && item.refId !== null) {
    return (
      <li className={`${OPEN_ROW} ${item.readAt ? '' : 'bg-brand-50'}`}>
        <Link
          href={threadLink(item.refId)}
          onClick={onOpen}
          className="flex items-center gap-2 px-3 py-2.5 hover:bg-brand-100"
        >
          <span className="min-w-0 flex-1 space-y-1">
            <span className="block text-sm text-slate-900">
              {!item.readAt && (
                <span
                  aria-label={t('unread')}
                  className="mr-1.5 inline-block h-2 w-2 rounded-full bg-red-600"
                />
              )}
              {headline(item)}
            </span>
            <span className="block text-xs text-slate-600">
              {t('outreachHint')} · {timeAgo(item.createdAt, locale)}
            </span>
          </span>
          <Icon icon={ChevronRight} size="sm" className={OPEN_CHEVRON} />
        </Link>
      </li>
    );
  }
  if (item.kind === 'MESSAGE_REPLY') {
    return (
      <li className={`${OPEN_ROW} ${item.readAt ? '' : 'bg-brand-50'}`}>
        <button
          type="button"
          onClick={() => {
            onOpen();
            openMessageWindow();
          }}
          className="flex w-full items-center gap-2 px-3 py-2.5 text-left hover:bg-brand-100"
        >
          <span className="min-w-0 flex-1 space-y-1">
            <span className="block text-sm text-slate-900">
              {!item.readAt && (
                <span
                  aria-label={t('unread')}
                  className="mr-1.5 inline-block h-2 w-2 rounded-full bg-red-600"
                />
              )}
              {headline(item)}
            </span>
            <span className="block text-xs text-slate-600">
              {t('messageHint')} · {timeAgo(item.createdAt, locale)}
            </span>
          </span>
          <Icon icon={ChevronRight} size="sm" className={OPEN_CHEVRON} />
        </button>
      </li>
    );
  }
  const nothingToOpen =
    item.jobs.length === 0 &&
    !(drafts && item.searchName) &&
    !item.alerts &&
    item.count <= item.jobs.length;
  return (
    <li className={`space-y-1.5 px-3 py-2.5 ${item.readAt ? '' : 'bg-brand-50'}`}>
      <p className="text-sm text-slate-900">
        {!item.readAt && (
          <span
            aria-label={t('unread')}
            className="mr-1.5 inline-block h-2 w-2 rounded-full bg-red-600"
          />
        )}
        {nothingToOpen && <InfoMark />}
        {headline(item)}
      </p>
      <p className="text-xs text-slate-600">
        {closed
          ? t('queueClosedHint')
          : drafts
            ? t('followUpDraftsHint')
            : offer
              ? t('offerNotesHint')
              : interview
                ? t('interviewHint')
                : kits
                  ? t('kitsHint')
                  : briefing
                    ? t('briefingHint')
                    : alerts
                      ? t(
                          item.kind === CHROME_DONE
                            ? 'chromeDoneHint'
                            : item.kind === CHROME_REMINDER
                              ? 'chromeReminderHint'
                              : 'alertJobsHint',
                          {
                            kept: item.kept,
                            hidden: item.hidden,
                            already: item.alerts?.already ?? 0,
                          },
                        )
                      : t('fitAtLeast', { fit: item.fitMin })}{' '}
        · {timeAgo(item.createdAt, locale)}
      </p>
      {kits && item.failed > 0 && (
        <p className="text-xs text-amber-800">{t('kitsFailedSome', { count: item.failed })}</p>
      )}
      {kits && item.belowTarget > 0 && item.target !== null && (
        <p className="text-xs text-amber-800">
          {t('kitsBelowTarget', { count: item.belowTarget, target: item.target })}
        </p>
      )}
      {kits && item.backupUsed > 0 && (
        <p className="text-xs text-slate-600">
          {t('kitsBackup', {
            count: item.backupUsed,
            mainAi: item.mainAi ? AI_CHATS[item.mainAi].name : '',
            backupAi: AI_CHATS[item.backupAi ?? 'NOVA'].name,
            reason: item.backupReason ?? 'other',
          })}
        </p>
      )}
      {kits && (item.rewritten ?? 0) > 0 && (
        <p className="text-xs font-medium text-emerald-800">
          {t('kitsRewritten', { count: item.rewritten ?? 0, score: item.avgScore ?? 0 })}
        </p>
      )}
      {kits && (item.blocked ?? 0) > 0 && (
        <p className="text-xs text-amber-800">{t('kitsBlocked', { count: item.blocked ?? 0 })}</p>
      )}
      {kits && item.usedMaster > 0 && (
        <p className="text-xs text-slate-600">{t('kitsUsedMaster', { count: item.usedMaster })}</p>
      )}
      {kits && item.costCents !== null && item.currency && (
        <p className="flex flex-wrap gap-1.5">
          <Tip text={t('kitsCostHint')}>
            <span className="rounded-full bg-slate-900 px-2 py-0.5 text-xs font-semibold text-white tabular-nums">
              {t('kitsCost', { cost: formatCost(item.costCents, item.currency, locale) })}
            </span>
          </Tip>
          {item.savedPercent > 0 && (
            <Tip text={t('kitsSavedHint')}>
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-200 ring-inset">
                {t('kitsSaved', { percent: item.savedPercent })}
              </span>
            </Tip>
          )}
        </p>
      )}
      {item.alerts && item.alerts.good > 0 && (
        <p className="text-xs font-medium text-emerald-800">
          {t('alertGood', { count: item.alerts.good, fit: item.fitMin })}
        </p>
      )}
      <ul className="space-y-1">
        {item.jobs.map((job) => (
          <JobRow
            key={job.id}
            job={job}
            onOpen={onOpen}
            showFit={!interview && !drafts && !offer && !closed}
          />
        ))}
      </ul>
      {drafts && item.searchName && (
        <Tip text={t('openDraftsTip')}>
          <a
            href={draftsLink(item.searchName)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2 py-0.5 text-xs font-semibold text-amber-300 hover:bg-slate-800"
          >
            <Icon icon={Check} size="xs" />
            {t('openDrafts')}
          </a>
        </Tip>
      )}
      {item.alerts && <AlertSummaryLines alerts={item.alerts} onOpen={onOpen} />}
      {item.count > item.jobs.length && (
        <Link href="/jobs" onClick={onOpen} className="text-xs text-brand-700 hover:underline">
          {alerts ? t('openJobs') : t('more', { count: item.count - item.jobs.length })}
        </Link>
      )}
    </li>
  );
}

/**
 * The bell in the header. Its red badge counts unread notifications; opening the list marks them
 * read. It asks for new ones every minute, and a pop-up (toast) says when one arrives.
 */
export function NotificationBell() {
  const t = useTranslations('Notifications');
  const router = useRouter();
  const toast = useToast();
  const headline = useHeadline();
  const { data } = useNotifications();
  const markRead = useMarkNotificationsRead();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const unread = data?.unread ?? 0;

  // A toast for each notification that came in while the app was open (not the old ones).
  const seen = useRef<Set<number> | null>(null);
  useEffect(() => {
    if (!data) return;
    const ids = new Set(data.items.map((item) => item.id));
    if (seen.current) {
      for (const item of data.items) {
        if (seen.current.has(item.id) || item.readAt) continue;
        const first = item.jobs[0];
        const link =
          KEY_POOL[item.kind]?.link ??
          (item.kind === JOB_CLEANUP_SOON || item.kind === JOB_CLEANUP_DONE
            ? CLEANUP_SETTINGS
            : undefined) ??
          (OUTREACH_KINDS.has(item.kind) && item.refId !== null
            ? threadLink(item.refId)
            : first && jobLink(first.id));
        toast(headline(item), {
          tone: 'info',
          action:
            item.kind === 'MESSAGE_REPLY'
              ? { label: t('show'), onClick: openMessageWindow }
              : link
                ? {
                    label: t('show'),
                    onClick: () => {
                      router.push(link);
                    },
                  }
                : undefined,
        });
      }
    }
    seen.current = ids;
  }, [data, toast, t, router, headline]);

  const close = useCallback(() => {
    setOpen(false);
  }, []);
  useDismiss(open, box, close);

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="true"
        aria-label={unread ? t('bellUnread', { count: unread }) : t('bell')}
        onClick={() => {
          setOpen((was) => !was);
          if (!open && unread) markRead.mutate();
        }}
        className="relative flex h-10 w-10 items-center justify-center rounded-md text-lg text-neutral-200 hover:bg-neutral-800 hover:text-white"
      >
        <Icon icon={Bell} size="md" />
        {unread > 0 && (
          <span
            aria-hidden
            className="absolute top-1 right-1 min-w-4 rounded-full bg-red-600 px-1 text-center text-[10px] leading-4 font-semibold text-white"
          >
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>
      {open && (
        <div
          role="dialog"
          aria-label={t('title')}
          className="fixed inset-x-4 top-16 z-50 overflow-hidden md:absolute md:inset-x-auto md:top-auto md:right-0 md:mt-2 md:w-[22rem] rounded-xl border border-slate-200 bg-white text-slate-900 shadow-xl"
        >
          <p className="border-b border-slate-200 px-3 py-2 text-sm font-semibold">{t('title')}</p>
          {data?.items.length ? (
            <ul className="max-h-[70vh] divide-y divide-slate-100 overflow-y-auto">
              {data.items.map((item) =>
                item.kind === KITS_FAILED ? (
                  <KitsFailedItem
                    key={item.id}
                    item={item}
                    onOpen={() => {
                      setOpen(false);
                    }}
                  />
                ) : item.kind === WEEKLY_REPORT ? (
                  <WeeklyItem
                    key={item.id}
                    item={item}
                    onOpen={() => {
                      setOpen(false);
                    }}
                  />
                ) : item.kind === AUTOPILOT ||
                  item.kind === MAIL_AUTO ||
                  item.kind === NO_REPLY_AUTO ? (
                  <AutopilotItem
                    key={item.id}
                    item={item}
                    onOpen={() => {
                      setOpen(false);
                    }}
                  />
                ) : item.kind === JOB_CLEANUP_SOON || item.kind === JOB_CLEANUP_DONE ? (
                  <CleanupItem
                    key={item.id}
                    item={item}
                    onOpen={() => {
                      setOpen(false);
                    }}
                  />
                ) : KEY_POOL[item.kind] ? (
                  <KeyItem
                    key={item.id}
                    item={item}
                    onOpen={() => {
                      setOpen(false);
                    }}
                  />
                ) : (
                  <Item
                    key={item.id}
                    item={item}
                    onOpen={() => {
                      setOpen(false);
                    }}
                  />
                ),
              )}
            </ul>
          ) : (
            <p className="px-3 py-4 text-sm text-slate-600">{t('empty')}</p>
          )}
        </div>
      )}
    </div>
  );
}
