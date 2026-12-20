import type {
  GmailSendStatus,
  JobContact,
  OutreachMessage,
  OutreachSendAttempt,
} from '@jobsearch/data';
import {
  useApproveOutreachSend,
  useGmailSending,
  useGmailStatus,
  useOutreachSendAttempts,
  useResolveOutreachSend,
} from '@jobsearch/data';
import { Check, RefreshCw, X } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { Icon } from '../../../components/Icon';
import { Tip } from '../../../components/Tip';
import { useErrorText } from '../../../i18n/useErrorText';

const BADGE: Record<GmailSendStatus, string> = {
  QUEUED: 'bg-slate-100 text-slate-800',
  SENDING: 'bg-amber-100 text-amber-900',
  SENT: 'bg-slate-900 text-amber-300',
  UNKNOWN: 'bg-amber-500 text-slate-900',
  FAILED: 'bg-red-50 text-red-800',
};
/** Failure codes the send job writes; anything else gets the general sentence. */
const FAILURES = [
  'GMAIL_SEND_OFF',
  'GMAIL_SEND_NOT_ALLOWED',
  'GMAIL_SEND_REVOKED',
  'GMAIL_REFUSED',
  'SEND_APPROVAL_OLD',
  'SEND_ADDRESS_CHANGED',
  'SEND_TEXT_CHANGED',
  'SEND_DAILY_LIMIT',
  'SEND_GAVE_UP',
  'CONTACT_BLOCKED',
];

function Tick() {
  return <Icon icon={Check} size="xs" />;
}

function Cross() {
  return <Icon icon={X} size="xs" />;
}

/** "Today: 3 / 20": mails sent (or waiting) today out of the daily limit. */
export function TodayCount({ leftToday, dailyLimit }: { leftToday: number; dailyLimit: number }) {
  const t = useTranslations('Jobs.people.send');
  return (
    <Tip text={t('todayTip', { limit: dailyLimit })}>
      <span className="rounded-full bg-slate-900 px-2.5 py-0.5 text-xs font-semibold text-amber-300">
        {t('today', { sent: dailyLimit - leftToday, limit: dailyLimit })}
      </span>
    </Tip>
  );
}

/**
 * The send box: from which allowed address, to whom, the exact text, and "I checked this
 * message". ✓ Send queues that exact version once; the server checks everything again just
 * before sending.
 */
function SendBox({
  threadId,
  contact,
  message,
  leftToday,
  dailyLimit,
  onClose,
}: {
  threadId: number;
  contact: JobContact;
  message: OutreachMessage;
  leftToday: number;
  dailyLimit: number;
  onClose: () => void;
}) {
  const t = useTranslations('Jobs.people.send');
  const errorText = useErrorText();
  const titleId = useId();
  const accounts = (useGmailStatus().data?.accounts ?? []).filter((a) => a.sendGrantedAt);
  const approve = useApproveOutreachSend(threadId);
  const [accountId, setAccountId] = useState<number | null>(null);
  const [checked, setChecked] = useState(false);
  const from = accountId ?? accounts[0]?.id ?? null;
  const full = leftToday <= 0;
  const reason = full ? t('fullTip') : !checked ? t('checkFirst') : null;
  const text = message.sourceLine ? `${message.body}\n\n${message.sourceLine}` : message.body;

  return (
    <div
      role="dialog"
      aria-labelledby={titleId}
      className="space-y-3 rounded-lg border-2 border-slate-900 bg-white p-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 id={titleId} className="text-sm font-semibold text-slate-900">
          {t('title')}
        </h4>
        <TodayCount leftToday={leftToday} dailyLimit={dailyLimit} />
      </div>
      {accounts.length === 0 ? (
        <p className="text-sm text-slate-700">
          {t('noAddress')}{' '}
          <a href="/settings" className="font-medium text-slate-900 underline">
            {t('openSettings')}
          </a>
        </p>
      ) : (
        <>
          <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-x-3 gap-y-2 text-sm">
            <label htmlFor={`${titleId}-from`} className="text-slate-600">
              {t('from')}
            </label>
            <select
              id={`${titleId}-from`}
              value={from ?? ''}
              onChange={(e) => {
                setAccountId(Number(e.target.value));
              }}
              className="rounded-md border border-slate-300 px-2 py-1.5 text-sm"
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.email}
                </option>
              ))}
            </select>
            <span className="text-slate-600">{t('to')}</span>
            <span className="truncate rounded-md bg-slate-50 px-2 py-1.5">
              {contact.name} · {contact.email}
            </span>
            <span className="text-slate-600">{t('subject')}</span>
            <span className="truncate rounded-md bg-slate-50 px-2 py-1.5">{message.subject}</span>
          </div>
          <p className="max-h-48 overflow-auto rounded-md border border-slate-200 p-2.5 text-sm whitespace-pre-line text-slate-800">
            {text}
          </p>
          <p className="text-xs text-slate-600">{t('version', { n: message.revision })}</p>
          <label className="flex items-center gap-2 text-sm font-medium text-slate-900">
            <input
              type="checkbox"
              checked={checked}
              onChange={(e) => {
                setChecked(e.target.checked);
              }}
              className="h-4 w-4 accent-slate-900"
            />
            {t('checked')}
          </label>
        </>
      )}
      {approve.error && (
        <p role="alert" className="text-xs text-red-700">
          {errorText(approve.error)}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Tip text={t('cancelTip')}>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-900 bg-white px-3 text-xs font-medium text-slate-900 hover:bg-slate-50"
          >
            <span className="text-red-700">
              <Cross />
            </span>
            {t('cancel')}
          </button>
        </Tip>
        {from !== null && (
          <Tip text={reason ?? t('sendTip')}>
            <button
              type="button"
              disabled={reason !== null || approve.isPending}
              onClick={() => {
                approve.mutate({ messageId: message.id, accountId: from }, { onSuccess: onClose });
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-slate-900 px-3 text-xs font-semibold text-amber-300 hover:bg-slate-800 disabled:opacity-50"
            >
              <Tick />
              {t('send')}
            </button>
          </Tip>
        )}
      </div>
      {reason && from !== null && <p className="text-right text-xs text-slate-600">{reason}</p>}
      <p className="text-xs text-slate-500">{t('safety')}</p>
    </div>
  );
}

/**
 * "Send with Gmail" for the saved version of an email step, when an admin turned sending on
 * for you and the person has an address. Hidden while a send of this version is under way.
 */
export function GmailSendButton({
  threadId,
  contact,
  message,
  dirty,
}: {
  threadId: number;
  contact: JobContact;
  message: OutreachMessage;
  /** Unsaved changes in the editor: save first, so the exact text is what you approve. */
  dirty: boolean;
}) {
  const t = useTranslations('Jobs.people.send');
  const sending = useGmailSending(Boolean(contact.email));
  const attempts = useOutreachSendAttempts(threadId, sending.data?.enabled === true);
  const [open, setOpen] = useState(false);
  if (!contact.email || !sending.data?.enabled) return null;
  const started = (attempts.data ?? []).some(
    (a) => a.messageId === message.id && a.status !== 'FAILED',
  );
  if (started) return null;
  if (open) {
    return (
      <SendBox
        threadId={threadId}
        contact={contact}
        message={message}
        leftToday={sending.data.leftToday}
        dailyLimit={sending.data.dailyLimit}
        onClose={() => {
          setOpen(false);
        }}
      />
    );
  }
  return (
    <Tip text={dirty ? t('saveFirst') : t('openTip')}>
      <button
        type="button"
        disabled={dirty}
        onClick={() => {
          setOpen(true);
        }}
        className="inline-flex h-8 items-center gap-1.5 rounded-md bg-slate-900 px-3 text-xs font-semibold text-amber-300 hover:bg-slate-800 disabled:opacity-50"
      >
        <Tick />
        {t('open')}
      </button>
    </Tip>
  );
}

function AttemptRow({ attempt }: { attempt: OutreachSendAttempt }) {
  const t = useTranslations('Jobs.people.send');
  const format = useFormatter();
  const errorText = useErrorText();
  const resolve = useResolveOutreachSend(attempt.threadId);
  const unknown = attempt.status === 'UNKNOWN';
  const failure =
    attempt.errorCode && FAILURES.includes(attempt.errorCode) ? attempt.errorCode : 'OTHER';
  const line =
    attempt.status === 'SENT' && attempt.sentAt
      ? t('line.SENT', {
          date: format.dateTime(new Date(attempt.sentAt), {
            dateStyle: 'medium',
            timeStyle: 'short',
          }),
          to: attempt.toAddress,
        })
      : attempt.status === 'FAILED'
        ? t(`failed.${failure}`)
        : t(`line.${attempt.status === 'SENT' ? 'SENT_UNDATED' : attempt.status}`, {
            to: attempt.toAddress,
          });

  return (
    <li
      className={`space-y-2 rounded-lg bg-white p-2.5 ${
        unknown ? 'border-2 border-amber-500' : 'border border-slate-200'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs text-slate-700">{line}</p>
        <span
          className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${BADGE[attempt.status]}`}
        >
          {t(`status.${attempt.status}`)}
        </span>
      </div>
      {unknown && (
        <div className="flex flex-wrap justify-end gap-2">
          <Tip text={t('wasSentTip')}>
            <button
              type="button"
              disabled={resolve.isPending}
              onClick={() => {
                resolve.mutate({ attemptId: attempt.id, action: 'WAS_SENT' });
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-slate-900 px-3 text-xs font-semibold text-amber-300 hover:bg-slate-800 disabled:opacity-50"
            >
              <Tick />
              {t('wasSent')}
            </button>
          </Tip>
          <Tip text={t('sendAgainTip')}>
            <button
              type="button"
              disabled={resolve.isPending}
              onClick={() => {
                resolve.mutate({ attemptId: attempt.id, action: 'SEND_AGAIN' });
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-900 bg-white px-3 text-xs font-medium text-slate-900 hover:bg-slate-50 disabled:opacity-50"
            >
              <Icon icon={RefreshCw} size="xs" inline />
              {t('sendAgain')}
            </button>
          </Tip>
        </div>
      )}
      {resolve.error && (
        <p role="alert" className="text-xs text-red-700">
          {errorText(resolve.error)}
        </p>
      )}
    </li>
  );
}

/** Gmail sends of this thread, newest first: Queued, Sending, Sent, Unknown or Failed. */
export function GmailSendHistory({ threadId }: { threadId: number }) {
  const t = useTranslations('Jobs.people.send');
  const sending = useGmailSending();
  const attempts = useOutreachSendAttempts(threadId, sending.data?.enabled === true);
  const list = attempts.data ?? [];
  if (list.length === 0) return null;
  return (
    <section className="space-y-2 border-t border-slate-200 pt-3">
      <h4 className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
        {t('history')}
      </h4>
      <ul className="space-y-2">
        {list.map((attempt) => (
          <AttemptRow key={attempt.id} attempt={attempt} />
        ))}
      </ul>
    </section>
  );
}
