import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithData } from '../../profile/test/render';
import { requests } from '../../profile/test/server';
import { NotificationSettings } from './NotificationSettings';

describe('Settings > Notifications > Weekly report', () => {
  it('is on by default and saves as soon as you switch it off', async () => {
    const user = userEvent.setup();
    renderWithData(<NotificationSettings />);
    const on = await screen.findByRole('checkbox', { name: 'Weekly report' });
    expect(on).toBeChecked();

    await user.click(on);

    expect(on).not.toBeChecked();
    expect(await screen.findByText('Saved.')).toBeVisible();
    expect(requests).toContainEqual({ operation: 'SetWeeklyReport', variables: { on: false } });
  });
});
