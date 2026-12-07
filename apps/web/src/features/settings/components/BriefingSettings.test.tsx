import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithData } from '../../profile/test/render';
import { requests } from '../../profile/test/server';
import { NotificationSettings } from './NotificationSettings';

describe('Settings > Notifications > Morning briefing', () => {
  it('saves a new briefing time by itself when you leave the box', async () => {
    const user = userEvent.setup();
    renderWithData(<NotificationSettings />);
    expect(await screen.findByRole('checkbox', { name: 'Morning briefing' })).toBeChecked();
    const at = screen.getByLabelText('At');
    expect(at).toHaveValue('07:30');

    await user.clear(at);
    await user.type(at, '08:15');
    await user.tab();

    expect(requests).toContainEqual({
      operation: 'SetBriefing',
      variables: { input: { on: true, at: '08:15' } },
    });
    expect(await screen.findByText('Saved.')).toBeVisible();
  });

  it('saves at once when you switch it off, and keeps the time', async () => {
    const user = userEvent.setup();
    renderWithData(<NotificationSettings />);
    await user.click(await screen.findByRole('checkbox', { name: 'Morning briefing' }));

    expect(requests).toContainEqual({
      operation: 'SetBriefing',
      variables: { input: { on: false, at: '07:30' } },
    });
    expect(screen.getByLabelText('At')).toBeDisabled();
  });
});
