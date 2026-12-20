import type { JobCleanup } from '@jobsearch/data';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse } from 'msw';
import { tipOf } from '../../../test/tips';
import { renderWithData } from '../../profile/test/render';
import { api, requests, server } from '../../profile/test/server';
import { JobCleanupCard } from './JobCleanupCard';

const START: JobCleanup = {
  days: 7,
  skippedDays: 60,
  lastRunAt: null,
  lastRemoved: null,
  dueTonight: 152,
  waitsForWarning: false,
};

function answers(start: Partial<JobCleanup> = {}, saveError = '') {
  let current: JobCleanup = { ...START, ...start };
  server.use(
    api.query('JobCleanup', () => HttpResponse.json({ data: { jobCleanup: current } })),
    api.mutation('SetJobCleanup', ({ variables }) => {
      requests.push({ operation: 'SetJobCleanup', variables });
      if (saveError) {
        return HttpResponse.json({
          data: null,
          errors: [{ message: 'no', extensions: { apiCode: saveError } }],
        });
      }
      const input = variables.input as Pick<JobCleanup, 'days' | 'skippedDays'>;
      current = { ...current, ...input, dueTonight: input.days === null ? 3 : current.dueTonight };
      return HttpResponse.json({ data: { setJobCleanup: current } });
    }),
  );
}

describe('Settings › Account › Job clean-up', () => {
  beforeEach(() => {
    requests.length = 0;
  });

  it('shows the chosen days, what is always kept, and tonight’s count', async () => {
    answers();
    renderWithData(<JobCleanupCard />);

    const card = await screen.findByRole('region', { name: 'Job clean-up' });
    const untouched = within(card).getByRole('group', { name: 'Remove untouched jobs after' });
    expect(within(untouched).getByRole('button', { name: '7 days' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(tipOf(within(untouched).getByRole('button', { name: 'Off' }))).toBe(
      'Keep every job ad until you delete it',
    );
    const skipped = within(card).getByRole('group', { name: 'Delete skipped jobs after' });
    expect(within(skipped).getByRole('button', { name: '60 days' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(card).getByText('Has People contacts')).toBeVisible();
    expect(
      within(card).getByText(
        'Tonight at 3:00: 152 jobs would be removed. Hidden jobs count too (they never come back).',
      ),
    ).toBeVisible();
    expect(within(card).getByText('Last clean-up: none yet.')).toBeVisible();
  });

  it('saves both choices when one changes', async () => {
    answers();
    const user = userEvent.setup();
    renderWithData(<JobCleanupCard />);
    const skipped = await screen.findByRole('group', { name: 'Delete skipped jobs after' });

    // The chosen one does nothing.
    await user.click(within(skipped).getByRole('button', { name: '60 days' }));
    await user.click(within(skipped).getByRole('button', { name: 'Never' }));

    expect(requests).toEqual([
      { operation: 'SetJobCleanup', variables: { input: { days: 7, skippedDays: null } } },
    ]);
    expect(
      await within(skipped).findByRole('button', { name: 'Never', pressed: true }),
    ).toBeVisible();
  });

  it('says when the bell warns first, when nothing is due, and when it is off', async () => {
    answers({ waitsForWarning: true, dueTonight: 1 });
    const user = userEvent.setup();
    const { unmount } = renderWithData(<JobCleanupCard />);
    expect(
      await screen.findByText(
        '1 job is due. The bell warns you first; they are removed two nights later.',
      ),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Off' }));
    expect(
      await screen.findByText(
        'Tonight at 3:00: 3 jobs would be removed. Hidden jobs count too (they never come back).',
      ),
    ).toBeVisible();
    unmount();

    answers({ dueTonight: 0 });
    const second = renderWithData(<JobCleanupCard />);
    expect(await screen.findByText('Tonight at 3:00: nothing to remove.')).toBeVisible();
    second.unmount();

    answers({ days: null, skippedDays: null, lastRunAt: '2026-12-10T03:00:00Z', lastRemoved: 4 });
    renderWithData(<JobCleanupCard />);
    expect(await screen.findByText('The clean-up is off. Nothing is removed.')).toBeVisible();
    expect(screen.getByText(/^Last clean-up: .*, 4 jobs removed\.$/)).toBeVisible();
  });

  it('shows why saving failed', async () => {
    answers({}, 'CLEANUP_DAYS');
    const user = userEvent.setup();
    renderWithData(<JobCleanupCard />);
    await user.click(await screen.findByRole('button', { name: '14 days' }));
    expect(await screen.findByRole('alert')).toBeVisible();
  });
});
