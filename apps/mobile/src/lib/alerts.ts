import type { AppNotification } from '@jobsearch/data';
import { useCallback } from 'react';
import { useLocale, useTranslations } from 'use-intl';
import { MAKER } from './maker';

/** The notifications that came in since the last check: unread, and not seen before. */
export function freshAlerts(
  items: AppNotification[],
  seen: ReadonlySet<number>,
): AppNotification[] {
  return items.filter((item) => item.readAt === null && !seen.has(item.id));
}

/**
 * Where tapping a phone alert takes you: the message window for an answer, the job for an
 * interview, else the list of alerts.
 */
export function alertLink(item: AppNotification): string {
  if (item.kind === 'MESSAGE_REPLY') return '/messages';
  const first = item.jobs[0];
  return (item.kind === 'INTERVIEW_SOON' || item.kind === 'OFFER_NOTES') && first
    ? `/job/${first.id}`
    : '/alerts';
}

/** Key pool notifications: one line each, no jobs. */
const KEY_POOL_TEXT: Partial<
  Record<
    string,
    | 'keyRequest'
    | 'poolLow'
    | 'keyApproved'
    | 'keyDenied'
    | 'keyEmpty'
    | 'keyLimit'
    | 'keyTakenBack'
    | 'keyWait'
  >
> = {
  KEY_REQUEST: 'keyRequest',
  POOL_LOW: 'poolLow',
  KEY_APPROVED: 'keyApproved',
  KEY_DENIED: 'keyDenied',
  KEY_EMPTY: 'keyEmpty',
  KEY_LIMIT: 'keyLimit',
  KEY_TAKEN_BACK: 'keyTakenBack',
  KEY_WAIT: 'keyWait',
};

/** A notification's first line, in your language, the same words as the website's bell. */
export function useHeadline() {
  const t = useTranslations('Alerts');
  const locale = useLocale();
  return useCallback(
    (item: AppNotification) => {
      if (item.kind === 'MESSAGE_REPLY') {
        return t('messageReply', { name: item.searchName || MAKER.name });
      }
      // Outreach notes hold only the thread's id, never the person's name.
      if (item.kind === 'OUTREACH_FOLLOW_UP') return t('outreachFollowUp');
      if (item.kind === 'OUTREACH_NO_RESPONSE') return t('outreachNoResponse');
      if (item.kind === 'PEOPLE_ALLOWED') return t('peopleAllowed');
      // The nightly job clean-up: Settings on the website changes it.
      if (item.kind === 'JOB_CLEANUP_SOON') return t('cleanupSoon', { count: item.count });
      if (item.kind === 'JOB_CLEANUP_DONE') return t('cleanupDone', { count: item.count });
      // A queued job's ad closed, so it left the Apply queue.
      if (item.kind === 'QUEUE_CLOSED') return t('queueClosed', { count: item.count });
      const key = KEY_POOL_TEXT[item.kind];
      if (key) return t(key, { name: item.searchName, count: item.count });
      if (item.kind === 'KITS_READY') {
        const ready = t('kitsReady', { count: item.count });
        if (!item.rewritten) return ready;
        // Autopilot rewrote your master resume: how many, their average score, and blocked lines.
        const rewritten = t('kitsRewritten', {
          count: item.rewritten,
          score: item.avgScore ?? 0,
        });
        return item.blocked
          ? `${ready}. ${rewritten} ${t('kitsBlocked', { count: item.blocked })}`
          : `${ready}. ${rewritten}`;
      }
      if (item.kind === 'BRIEFING' && item.briefing) {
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
      if (item.kind === 'WEEKLY_REPORT' && item.weekly) {
        return t('weekly', {
          applied: item.weekly.applied,
          replies: item.weekly.replies,
          good: item.weekly.goodJobs,
        });
      }
      if (item.kind === 'KITS_FAILED') return t('kitsFailed');
      if (item.kind === 'MAIL_AUTO') return t('mailAuto', { count: item.count });
      if (item.kind === 'NO_REPLY_AUTO') return t('noReplyAuto', { count: item.count });
      if (item.kind === 'FOLLOW_UP_DRAFTS') return t('followUpDrafts', { count: item.count });
      if (item.kind === 'OFFER_NOTES') {
        return t('offerNotes', { company: item.jobs[0]?.company ?? '' });
      }
      if (item.kind === 'AUTOPILOT') {
        return t('autopilot', { search: item.searchName, count: item.count });
      }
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
