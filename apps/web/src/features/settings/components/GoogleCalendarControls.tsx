import type { GoogleCalendarStatus } from '@jobsearch/data';
import { CALENDAR_CONNECT_URL, useDisconnectGoogleCalendar } from '@jobsearch/data';
import { CalendarDays, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Icon } from '../../../components/Icon';
import { Tip } from '../../../components/Tip';
import { TipButton } from '../../../components/TipButton';
import { useErrorText } from '../../../i18n/useErrorText';

const RESULTS = ['connected', 'denied', 'error', 'not-configured'] as const;
export type CalendarResult = (typeof RESULTS)[number];

/** What Google's sign-in left in the address (?calendar=connected). Only reads. */
export function calendarCameBackWith(): CalendarResult | null {
  if (typeof window === 'undefined') return null;
  const value = new URLSearchParams(window.location.search).get('calendar');
  return RESULTS.find((known) => known === value) ?? null;
}

/** The green or red note after coming back from Google's Calendar screen. */
export function CalendarResultNote({ result }: { result: CalendarResult }) {
  const t = useTranslations('Settings.calendar');
  return (
    <p
      role={result === 'connected' ? 'status' : 'alert'}
      className={`rounded-md border p-3 text-sm ${
        result === 'connected'
          ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
          : 'border-red-200 bg-red-50 text-red-800'
      }`}
    >
      {t(`result.${result}`)}
    </p>
  );
}

/**
 * Calendar on one Google account row, next to "Follow-up drafts". The app keeps one calendar
 * per user, so only the row whose address matches shows the black-and-gold chip and its ✕.
 * While no calendar is connected, every row offers "Add Calendar": the one "Continue with
 * Google" already asks for it, so this is only for people who unticked it at Google or
 * connected before Calendar was part of it.
 */
export function GoogleCalendarControls({
  email,
  calendar,
}: {
  email: string;
  calendar: GoogleCalendarStatus | undefined;
}) {
  const t = useTranslations('Settings.calendar');
  const errorText = useErrorText();
  const disconnect = useDisconnectGoogleCalendar();
  if (!calendar) return null;

  if (calendar.email === email) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1 rounded-full bg-slate-900 px-2 py-0.5 text-xs font-semibold whitespace-nowrap text-amber-300">
          <Icon icon={CalendarDays} size="xs" />
          {t('chip')}
        </span>
        <TipButton
          tip={t('stop')}
          tone="no"
          icon={X}
          disabled={disconnect.isPending}
          onClick={() => {
            disconnect.mutate();
          }}
        />
        {calendar.lastError && (
          <p role="alert" className="w-full text-xs text-red-700">
            {calendar.lastError}
          </p>
        )}
        {disconnect.error && (
          <p role="alert" className="w-full text-xs text-red-700">
            {errorText(disconnect.error)}
          </p>
        )}
      </div>
    );
  }

  if (calendar.email || !calendar.configured) return null;
  return (
    <Tip text={t('addTip')}>
      <a
        href={CALENDAR_CONNECT_URL}
        aria-label={t('addLabel', { email })}
        className="inline-flex items-center gap-1.5 rounded-md border border-slate-900 bg-white px-2.5 py-1 text-xs font-semibold text-slate-900 hover:bg-slate-50"
      >
        <Icon icon={CalendarDays} size="xs" />
        {t('add')}
      </a>
    </Tip>
  );
}

/**
 * Rare: the calendar sits on a Google address that isn't connected for Gmail. It then gets its
 * own row in the same list, so there is still only one Google card.
 */
export function CalendarOnlyRow({ calendar }: { calendar: GoogleCalendarStatus }) {
  const t = useTranslations('Settings.calendar');
  if (!calendar.email) return null;
  return (
    <li className="flex flex-wrap items-center gap-2 px-3 py-2">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-slate-900">{calendar.email}</p>
        <p className="text-xs text-slate-600">{t('only')}</p>
      </div>
      <GoogleCalendarControls email={calendar.email} calendar={calendar} />
    </li>
  );
}
