import { renderHook } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { IntlProvider } from 'use-intl';
import en from '../i18n/en.json';
import { notification } from '../test/fakeApi';
import { useHeadline } from './alerts';

async function headline() {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <IntlProvider locale="en" messages={en} timeZone="UTC">
      {children}
    </IntlProvider>
  );
  const { result } = await renderHook(() => useHeadline(), { wrapper });
  return result.current;
}

const none = { newJobs: 0, kits: 0, followUps: 0, interviews: 0, replies: 0 };

describe('useHeadline', () => {
  it('sums up the morning briefing', async () => {
    const say = await headline();
    expect(
      say(
        notification({
          id: 1,
          kind: 'BRIEFING',
          briefing: { newJobs: 2, kits: 1, interviews: 1, followUps: 3, replies: 1 },
        }),
      ),
    ).toBe(
      'Good morning: 2 new jobs, 1 kit ready, 1 interview today, 3 follow-ups due, 1 employer reply',
    );
    expect(say(notification({ id: 1, kind: 'BRIEFING', briefing: none }))).toBe('Good morning');
  });

  it('sums up the weekly report', async () => {
    const say = await headline();
    const weekly = {
      applied: 3,
      replies: 1,
      interviews: 1,
      newJobs: 9,
      goodJobs: 2,
      alerts: 0,
      tips: 0,
      best: null,
      pause: null,
    };
    expect(say(notification({ id: 1, kind: 'WEEKLY_REPORT', weekly }))).toBe(
      'Your week: 3 applied, 1 reply, 2 good jobs',
    );
  });

  it('names the apply kits and autopilot', async () => {
    const say = await headline();
    expect(say(notification({ id: 1, kind: 'KITS_READY', count: 2 }))).toBe(
      '2 apply kits are ready to check',
    );
    expect(
      say(notification({ id: 1, kind: 'KITS_READY', count: 2, rewritten: 2, avgScore: 87 })),
    ).toBe('2 apply kits are ready to check. 2 resumes rewritten, 0 new facts, average 87%.');
    expect(
      say(
        notification({
          id: 1,
          kind: 'KITS_READY',
          count: 1,
          rewritten: 1,
          avgScore: 90,
          blocked: 3,
        }),
      ),
    ).toBe(
      '1 apply kit is ready to check. 1 resume rewritten, 0 new facts, average 90%. The fact check blocked 3 lines.',
    );
    expect(say(notification({ id: 1, kind: 'KITS_FAILED' }))).toBe('Apply kits were not written');
    expect(say(notification({ id: 1, kind: 'MAIL_AUTO', count: 2 }))).toBe(
      'Gmail moved 2 jobs in your tracker',
    );
    expect(say(notification({ id: 1, kind: 'AUTOPILOT', searchName: 'Data', count: 1 }))).toBe(
      'Autopilot for “Data”: 1 job queued',
    );
  });

  it('tells an account it can use People now', async () => {
    const say = await headline();
    expect(say(notification({ id: 1, kind: 'PEOPLE_ALLOWED' }))).toBe(
      "You can now use People: a job's People tab shows who is hiring there.",
    );
  });

  it('tells you what the job clean-up will remove and removed', async () => {
    const say = await headline();
    expect(say(notification({ id: 2, kind: 'JOB_CLEANUP_SOON', count: 152 }))).toBe(
      "152 old job ads you didn't touch will be removed in 2 nights.",
    );
    expect(say(notification({ id: 3, kind: 'JOB_CLEANUP_DONE', count: 1 }))).toBe(
      '1 old job ad was removed (untouched or skipped).',
    );
  });
});
