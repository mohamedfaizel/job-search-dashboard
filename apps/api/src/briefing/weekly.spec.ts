import { describe, expect, it } from 'vitest';
import type { SearchWeek, WeeklyCounts } from './weekly';
import { bestSearch, hasWeek, isWeeklyDue, pauseSearch, weeklyText } from './weekly';

const week = (over: Partial<SearchWeek>): SearchWeek => ({
  id: 1,
  name: 'A',
  scheduled: true,
  jobs: 0,
  good: 0,
  ...over,
});
const counts: WeeklyCounts = {
  applied: 3,
  replies: 1,
  interviews: 1,
  newJobs: 20,
  goodJobs: 1,
  alerts: 0,
  tips: 0,
};

describe('weekly report', () => {
  it('picks the search with the most good jobs, more jobs breaking a tie', () => {
    expect(bestSearch([])).toBeNull();
    expect(bestSearch([week({ jobs: 9 })])).toBeNull();
    const a = week({ id: 1, good: 2, jobs: 3 });
    const b = week({ id: 2, good: 2, jobs: 5 });
    const c = week({ id: 3, good: 1, jobs: 9 });
    expect(bestSearch([a, b, c])).toBe(b);
    expect(bestSearch([c, a])).toBe(a);
  });

  it('asks to pause only a scheduled search with many jobs and none good', () => {
    expect(pauseSearch([week({ jobs: 4 })])).toBeNull();
    expect(pauseSearch([week({ jobs: 9, good: 1 })])).toBeNull();
    expect(pauseSearch([week({ jobs: 9, scheduled: false })])).toBeNull();
    const small = week({ id: 1, jobs: 5 });
    const big = week({ id: 2, jobs: 12 });
    expect(pauseSearch([small, big])).toBe(big);
    expect(pauseSearch([big, small])).toBe(big);
  });

  it('knows a quiet week', () => {
    expect(hasWeek({ ...counts, applied: 0, replies: 0, newJobs: 0, goodJobs: 0 })).toBe(false);
    expect(hasWeek(counts)).toBe(true);
  });

  it('writes the push in your language', () => {
    expect(weeklyText(counts, 'en', null, null)).toEqual({
      title: 'Your week: 3 applied, 1 reply, 1 good job',
      body: '',
    });
    const best = week({ name: 'Frontend', good: 4 });
    const pause = week({ name: 'Sales', jobs: 8 });
    expect(weeklyText({ ...counts, replies: 2, goodJobs: 4 }, 'de', best, pause)).toEqual({
      title: 'Deine Woche: 3 beworben, 2 Antworten, 4 gute Jobs',
      body: 'Beste Suche: Frontend (4 gute)\n„Sales“ pausieren? Diese Woche keine guten Jobs',
    });
    expect(weeklyText(counts, 'de', null, null).title).toBe(
      'Deine Woche: 3 beworben, 1 Antwort, 1 guter Job',
    );
    // The Alerts line: what your job alert emails brought this week.
    expect(weeklyText({ ...counts, alerts: 7 }, 'en', null, null).body).toBe(
      'Alerts: 7 jobs from your job alert emails',
    );
    // The search tuner line: tips waiting for your answer.
    expect(weeklyText({ ...counts, tips: 1 }, 'en', null, null).body).toBe(
      'Search tuner: 1 tip from the jobs you hid',
    );
    expect(weeklyText({ ...counts, tips: 2 }, 'de', null, null).body).toBe(
      'Such-Tuner: 2 Tipps aus den Jobs, die du ausgeblendet hast',
    );
  });
});

describe('isWeeklyDue', () => {
  // 2026-11-29 is a Sunday.
  const at = (day: number, h: number) => new Date(2026, 10, day, h, 0);
  it('is due from Sunday 18:00 on, once, and catches up later in the week', () => {
    expect(isWeeklyDue(at(29, 17), at(29, 17))).toBe(false);
    expect(isWeeklyDue(at(29, 17), at(29, 18))).toBe(true);
    expect(isWeeklyDue(at(29, 18), at(29, 19))).toBe(false);
    // PC off on Sunday: sent on Wednesday.
    expect(isWeeklyDue(at(28, 12), new Date(2026, 11, 2, 9))).toBe(true);
    // Sunday morning: last week's was already sent.
    expect(isWeeklyDue(at(23, 18), at(29, 10))).toBe(false);
    expect(isWeeklyDue(null, at(26, 10))).toBe(true);
  });
});
