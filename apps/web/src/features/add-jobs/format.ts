import { useFormatter } from 'next-intl';
import { useCallback } from 'react';

/**
 * "2 Nov 2026, 14:05" in your language and your own time zone: import times are moments, not
 * just days, so the app-wide UTC would show them off by your offset. Add jobs loads its data in
 * the browser only, so the server never renders these.
 */
export function useDateTime() {
  const format = useFormatter();
  return useCallback(
    (iso: string) =>
      format.dateTime(new Date(iso), {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      }),
    [format],
  );
}

/**
 * A JSearch search that waits because the month's limit is used up carries the note
 * "JSEARCH_PAUSED 2026-12-01" (the day it runs again). Returns that day, or null.
 */
export function jsearchPausedUntil(note: string | null | undefined): string | null {
  const match = /^JSEARCH_PAUSED (\d{4}-\d{2}-\d{2})$/.exec(note ?? '');
  return match?.[1] ?? null;
}

/** "1 Dec 2026" in your language, for a day such as "2026-12-01". */
export function useDay() {
  const format = useFormatter();
  return useCallback(
    (day: string) =>
      format.dateTime(new Date(`${day}T00:00:00Z`), { dateStyle: 'medium', timeZone: 'UTC' }),
    [format],
  );
}

/** The first day of next month (UTC), e.g. "2026-12-01": when a used-up JSearch plan starts again. */
export function nextMonthStart(now: Date): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1))
    .toISOString()
    .slice(0, 10);
}
