/** One saved search's week: the new jobs its runs brought, and how many fit you. */
export interface SearchWeek {
  id: number;
  name: string;
  /** It runs by itself (its schedule is not OFF), so pausing it saves credits. */
  scheduled: boolean;
  /** New jobs its runs put on your list this week. */
  jobs: number;
  /** Of those, the ones with at least your "match" Fit %. */
  good: number;
}

/** What the weekly report counts. */
export interface WeeklyCounts {
  /** Jobs you marked Applied this week. */
  applied: number;
  /** Employer replies this week: moved to Interviewing, Offer or Rejected. */
  replies: number;
  /** Of those, the interviews. */
  interviews: number;
  /** New jobs on your list this week. */
  newJobs: number;
  /** Of those, the ones with at least your "match" Fit %. */
  goodJobs: number;
  /** Of the new jobs, the ones from your job alert emails. */
  alerts: number;
  /** Search tuner tips waiting for your answer (Saved searches). */
  tips: number;
}

/** A search needs this many new jobs in a week, none of them good, before the report says pause. */
export const PAUSE_MIN_JOBS = 5;

/** The search that brought the most good jobs (more jobs breaks a tie). Null when none did. */
export function bestSearch(weeks: SearchWeek[]): SearchWeek | null {
  let best: SearchWeek | null = null;
  for (const week of weeks) {
    if (week.good === 0) continue;
    if (!best || week.good > best.good || (week.good === best.good && week.jobs > best.jobs)) {
      best = week;
    }
  }
  return best;
}

/**
 * The scheduled search to pause: it brought at least PAUSE_MIN_JOBS new jobs and none of them
 * fit you. The one with the most jobs is named. Null when every search earns its runs.
 */
export function pauseSearch(weeks: SearchWeek[]): SearchWeek | null {
  let pick: SearchWeek | null = null;
  for (const week of weeks) {
    if (!week.scheduled || week.good > 0 || week.jobs < PAUSE_MIN_JOBS) continue;
    if (!pick || week.jobs > pick.jobs) pick = week;
  }
  return pick;
}

export const hasWeek = (c: WeeklyCounts): boolean => c.applied + c.replies + c.newJobs > 0;

type Lang = 'en' | 'de';

const WORDS: Record<
  Lang,
  {
    title: string;
    applied: (n: number) => string;
    replies: (n: number) => string;
    goodJobs: (n: number) => string;
    alerts: (n: number) => string;
    tips: (n: number) => string;
    best: (name: string, n: number) => string;
    pause: (name: string) => string;
  }
> = {
  en: {
    title: 'Your week',
    applied: (n) => `${String(n)} applied`,
    replies: (n) => `${String(n)} ${n === 1 ? 'reply' : 'replies'}`,
    goodJobs: (n) => `${String(n)} good ${n === 1 ? 'job' : 'jobs'}`,
    alerts: (n) => `Alerts: ${String(n)} ${n === 1 ? 'job' : 'jobs'} from your job alert emails`,
    tips: (n) => `Search tuner: ${String(n)} ${n === 1 ? 'tip' : 'tips'} from the jobs you hid`,
    best: (name, n) => `Best search: ${name} (${String(n)} good)`,
    pause: (name) => `Pause "${name}"? No good jobs this week`,
  },
  de: {
    title: 'Deine Woche',
    applied: (n) => `${String(n)} beworben`,
    replies: (n) => `${String(n)} ${n === 1 ? 'Antwort' : 'Antworten'}`,
    goodJobs: (n) => `${String(n)} ${n === 1 ? 'guter Job' : 'gute Jobs'}`,
    alerts: (n) => `Alerts: ${String(n)} ${n === 1 ? 'Job' : 'Jobs'} aus deinen Job-Alert-E-Mails`,
    tips: (n) =>
      `Such-Tuner: ${String(n)} ${n === 1 ? 'Tipp' : 'Tipps'} aus den Jobs, die du ausgeblendet hast`,
    best: (name, n) => `Beste Suche: ${name} (${String(n)} gute)`,
    pause: (name) => `„${name}“ pausieren? Diese Woche keine guten Jobs`,
  },
};

/** The push message: "Your week: 3 applied, 1 reply, 8 good jobs", then best and pause lines. */
export function weeklyText(
  counts: WeeklyCounts,
  locale: string,
  best: SearchWeek | null,
  pause: SearchWeek | null,
): { title: string; body: string } {
  const w = WORDS[locale === 'de' ? 'de' : 'en'];
  const parts = [w.applied(counts.applied), w.replies(counts.replies), w.goodJobs(counts.goodJobs)];
  const lines = [
    best ? w.best(best.name, best.good) : '',
    pause ? w.pause(pause.name) : '',
    counts.alerts > 0 ? w.alerts(counts.alerts) : '',
    counts.tips > 0 ? w.tips(counts.tips) : '',
  ];
  return { title: `${w.title}: ${parts.join(', ')}`, body: lines.filter(Boolean).join('\n') };
}

/** Sunday 18:00, server time: when the weekly report is due. */
const REPORT_DAY = 0;
const REPORT_HOUR = 18;

/**
 * True when the latest Sunday 18:00 has passed and no report went out since. So a Sunday missed
 * while the PC was off is sent as soon as the app runs again, and only once.
 */
export function isWeeklyDue(sentAt: Date | null, now: Date): boolean {
  const due = new Date(now);
  due.setDate(now.getDate() - ((now.getDay() - REPORT_DAY + 7) % 7));
  due.setHours(REPORT_HOUR, 0, 0, 0);
  // Sunday before 18:00: the one due is last week's.
  if (due > now) due.setDate(due.getDate() - 7);
  return !sentAt || sentAt < due;
}
