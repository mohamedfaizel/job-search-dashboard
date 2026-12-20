import {
  CALENDAR_CONNECT_URL,
  useDisconnectGoogleCalendar,
  useGoogleCalendar,
  useMe,
} from '@jobsearch/data';
import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Icon } from '../../../components/Icon';
import { TipButton } from '../../../components/TipButton';
import { useErrorText } from '../../../i18n/useErrorText';
import { CardTitle } from './SettingRow';

const RESULTS = ['connected', 'denied', 'error', 'not-configured'] as const;
type Result = (typeof RESULTS)[number];

/** What Google's sign-in left in the address (?calendar=connected). Only reads. */
function cameBackWith(): Result | null {
  if (typeof window === 'undefined') return null;
  const value = new URLSearchParams(window.location.search).get('calendar');
  return RESULTS.find((known) => known === value) ?? null;
}

function clearCameBack(): void {
  const url = new URL(window.location.href);
  if (!url.searchParams.has('calendar')) return;
  url.searchParams.delete('calendar');
  window.history.replaceState(null, '', url);
}

/**
 * Settings > Gmail > Google Calendar: once connected, each interview date you set becomes an
 * event in your calendar, with the job link and your prep notes. It moves and goes away with
 * the date.
 */
export function GoogleCalendarCard() {
  const t = useTranslations('Settings.calendar');
  const errorText = useErrorText();
  const isAdmin = useMe().data?.role === 'ADMIN';
  const status = useGoogleCalendar();
  const disconnect = useDisconnectGoogleCalendar();
  const [result] = useState(cameBackWith);
  useEffect(clearCameBack, []);

  return (
    <section
      aria-labelledby="calendar-title"
      className="space-y-2 rounded-lg border border-slate-200 bg-white px-4 py-3"
    >
      {/* One line: title and ⓘ, then who is connected and ✕, or the Connect button. */}
      <CardTitle
        id="calendar-title"
        title={t('title')}
        tip={`${t('intro')} ${t('privacy')}`}
        guide="calendar"
      >
        {status.isPending ? (
          <span className="text-sm text-slate-600">{t('loading')}</span>
        ) : status.isError ? null : status.data.email ? (
          <>
            <span className="truncate rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
              {t('connectedAs', { email: status.data.email })}
            </span>
            <TipButton
              tip={t('disconnect')}
              tone="no"
              disabled={disconnect.isPending}
              onClick={() => {
                disconnect.mutate();
              }}
            >
              <Icon icon={X} />
            </TipButton>
          </>
        ) : status.data.configured ? (
          <a
            href={CALENDAR_CONNECT_URL}
            className="rounded-md border border-slate-900 bg-white px-2.5 py-1 text-xs font-semibold text-slate-900 hover:bg-slate-50"
          >
            <span aria-hidden="true">+ </span>
            {t('connect')}
          </a>
        ) : null}
      </CardTitle>

      {result && (
        <p
          role={result === 'connected' ? 'status' : 'alert'}
          className={`rounded-md border p-2.5 text-sm ${
            result === 'connected'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          {t(`result.${result}`)}
        </p>
      )}
      {status.isError && (
        <p role="alert" className="text-sm text-red-700">
          {errorText(status.error)}
        </p>
      )}
      {status.data && !status.data.email && !status.data.configured && (
        <p className="text-sm text-amber-800">{isAdmin ? t('notConfigured') : t('notAvailable')}</p>
      )}
      {status.data?.lastError && (
        <p role="alert" className="text-xs text-red-700">
          {status.data.lastError}
        </p>
      )}
      {disconnect.error && (
        <p role="alert" className="text-sm text-red-700">
          {errorText(disconnect.error)}
        </p>
      )}
    </section>
  );
}
