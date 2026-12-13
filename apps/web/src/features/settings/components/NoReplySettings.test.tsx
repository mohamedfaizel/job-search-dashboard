import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse } from 'msw';
import { renderWithData } from '../../profile/test/render';
import { api, requests, server } from '../../profile/test/server';
import { NotificationSettings } from './NotificationSettings';

const NAME = 'Move quiet applications to No reply';

describe('Settings > Notifications > No reply', () => {
  it('is on by default and saves as soon as you switch it off', async () => {
    const user = userEvent.setup();
    renderWithData(<NotificationSettings />);
    const box = await screen.findByRole('checkbox', { name: new RegExp(NAME) });
    expect(box).toBeChecked();

    await user.click(box);

    expect(box).not.toBeChecked();
    expect(requests).toContainEqual({ operation: 'SetAutoNoReply', variables: { on: false } });
    expect(await screen.findAllByText('Saved.')).not.toHaveLength(0);
  });

  it('says so when saving fails', async () => {
    server.use(
      api.mutation('SetAutoNoReply', () =>
        HttpResponse.json({ errors: [{ message: 'Could not save' }] }),
      ),
    );
    const user = userEvent.setup();
    renderWithData(<NotificationSettings />);
    await user.click(await screen.findByRole('checkbox', { name: new RegExp(NAME) }));
    expect(await screen.findByRole('alert')).toBeVisible();
  });
});
