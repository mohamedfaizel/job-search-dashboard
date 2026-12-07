import type { GmailAccount } from '@jobsearch/data';
import { GMAIL_SEND_CONNECT_URL, useGmailSending, useStopGmailSending } from '@jobsearch/data';
import { useFormatter, useTranslations } from 'next-intl';
import { useErrorText } from '../../../i18n/useErrorText';

const SEND_RESULTS = ['connected', 'denied', 'error', 'not-configured', 'off', 'not-connected'];
export type SendResult = (typeof SEND_RESULTS)[number];

/** What Google's "Allow sending" left in the address (?gmailSend=connected). Only reads. */
export function sendCameBackWith(): SendResult | null {
  if (typeof window === 'undefined') return null;
  const value = new URLSearchParams(window.location.search).get('gmailSend');
  return SEND_RESULTS.find((known) => known === value) ?? null;
}

/** The answer after "Allow sending", green when it worked. */
export function SendResultNote({ result }: { result: SendResult }) {
  const t = useTranslations('Settings.mail.send');
  const ok = result === 'connected';
  return (
    <p
      role={ok ? 'status' : 'alert'}
      className={`rounded-md border p-3 text-sm ${
        ok ? 'border-amber-300 bg-amber-50 text-slate-900' : 'border-red-200 bg-red-50 text-red-800'
      }`}
    >
      {t(`result.${result}`)}
    </p>
  );
}

function Tick() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      aria-hidden="true"
    >
      <path d="M5 12l5 5L20 7" />
    </svg>
  );
}

function Cross() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      aria-hidden="true"
    >
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

/**
 * Under one connected address: "Sending allowed" with ✕ Stop sending, or ✓ Allow sending (a
 * second Google question, for sending only). Shown only when an admin turned Gmail sending on
 * for you; reading works the same either way.
 */
export function GmailSendControls({ account }: { account: GmailAccount }) {
  const t = useTranslations('Settings.mail.send');
  const format = useFormatter();
  const errorText = useErrorText();
  const sending = useGmailSending();
  const stop = useStopGmailSending();
  if (!sending.data?.enabled) return null;
  const { leftToday, dailyLimit } = sending.data;
  const allowed = account.sendGrantedAt !== null;

  return (
    <div className="mt-2 flex w-full flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2">
      <div className="min-w-0 text-sm text-slate-700">
        <span
          className={`mr-2 inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${
            allowed ? 'bg-slate-900 text-amber-300' : 'bg-slate-100 text-slate-700'
          }`}
        >
          {allowed ? t('allowedBadge') : t('readingOnly')}
        </span>
        {allowed && account.sendGrantedAt
          ? t('allowedOn', {
              date: format.dateTime(new Date(account.sendGrantedAt), { dateStyle: 'medium' }),
              sent: dailyLimit - leftToday,
              limit: dailyLimit,
            })
          : t('askHint')}
      </div>
      {allowed ? (
        <button
          type="button"
          title={t('stopTip')}
          aria-label={t('stopLabel', { email: account.email })}
          disabled={stop.isPending}
          onClick={() => {
            stop.mutate(account.id);
          }}
          className="inline-flex items-center gap-2 rounded-md border border-slate-900 bg-white px-3 py-1.5 text-sm text-slate-900 hover:bg-slate-50 disabled:opacity-60"
        >
          <span className="text-red-700">
            <Cross />
          </span>
          {t('stop')}
        </button>
      ) : (
        <a
          href={GMAIL_SEND_CONNECT_URL}
          title={t('allowTip')}
          aria-label={t('allowLabel', { email: account.email })}
          className="inline-flex items-center gap-2 rounded-md bg-slate-900 px-3 py-1.5 text-sm font-semibold text-amber-300 hover:bg-slate-800"
        >
          <Tick />
          {t('allow')}
        </a>
      )}
      {stop.error && (
        <p role="alert" className="w-full text-xs text-red-700">
          {errorText(stop.error)}
        </p>
      )}
    </div>
  );
}
