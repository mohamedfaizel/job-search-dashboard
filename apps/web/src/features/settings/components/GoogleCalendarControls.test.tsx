import { CALENDAR_CONNECT_URL } from '@jobsearch/data';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse } from 'msw';
import { renderWithData } from '../../profile/test/render';
import { api, gmail, requests, server } from '../../profile/test/server';
import { SettingsPage } from '../SettingsPage';

const ACCOUNT = {
  id: 1,
  email: 'me@gmail.com',
  connectedAt: '2026-11-01T08:00:00.000Z',
  lastSyncAt: null,
  lastError: null,
  sendGrantedAt: null,
  draftGrantedAt: null,
};

async function openGoogleTab() {
  const user = userEvent.setup();
  renderWithData(<SettingsPage />);
  await user.click(screen.getByRole('tab', { name: 'Google' }));
  return { user, section: await screen.findByRole('region', { name: 'Google' }) };
}

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

describe('Google Calendar inside the Google card', () => {
  it('has no card of its own: one Google card only', async () => {
    await openGoogleTab();
    await screen.findByRole('region', { name: 'How we use your Google account' });
    expect(screen.queryByRole('region', { name: /Calendar/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Calendar/ })).not.toBeInTheDocument();
  });

  it('offers "Add Calendar" on the account row when Calendar was not allowed', async () => {
    gmail.accounts = [{ ...ACCOUNT }];
    const { section } = await openGoogleTab();
    const link = await within(section).findByRole('link', {
      name: 'Add Google Calendar for me@gmail.com',
    });
    expect(link).toHaveAttribute('href', CALENDAR_CONNECT_URL);
    expect(link).toHaveTextContent('Add Calendar');
    expect(CALENDAR_CONNECT_URL).toMatch(/\/gmail\/calendar\/connect$/);
  });

  it('shows the Calendar chip on the matching row and stops it with ✕', async () => {
    gmail.accounts = [{ ...ACCOUNT }];
    gmail.calendar = 'me@gmail.com';
    const { user, section } = await openGoogleTab();
    expect(await within(section).findByText('Calendar')).toBeVisible();
    await user.click(
      within(section).getByRole('button', {
        name: 'Stop adding interviews to this calendar. Events already added stay there.',
      }),
    );
    expect(
      await within(section).findByRole('link', { name: 'Add Google Calendar for me@gmail.com' }),
    ).toBeVisible();
    expect(requests.map((r) => r.operation)).toContain('DisconnectGoogleCalendar');
  });

  it('shows nothing on a row when Calendar is on another address', async () => {
    gmail.accounts = [{ ...ACCOUNT }, { ...ACCOUNT, id: 2, email: 'work@gmail.com' }];
    gmail.calendar = 'work@gmail.com';
    const { section } = await openGoogleTab();
    const rows = await within(section).findAllByRole('listitem');
    expect(await within(rows[1]!).findByText('Calendar')).toBeVisible();
    expect(within(rows[0]!).queryByText('Calendar')).not.toBeInTheDocument();
    expect(within(section).queryByRole('link', { name: /Add Google Calendar/ })).toBeNull();
  });

  it('gives a calendar without a Gmail row its own row in the same list', async () => {
    gmail.calendar = 'cal@gmail.com';
    const { section } = await openGoogleTab();
    const row = (await within(section).findByText('cal@gmail.com')).closest('li')!;
    expect(within(row).getByText('Calendar only')).toBeVisible();
    expect(within(row).getByText('Calendar')).toBeVisible();
  });

  it('shows the last calendar problem and a failed stop on the row', async () => {
    gmail.accounts = [{ ...ACCOUNT }];
    server.use(
      api.query('GoogleCalendar', () =>
        HttpResponse.json({
          data: {
            googleCalendar: { configured: true, email: 'me@gmail.com', lastError: 'Token expired' },
          },
        }),
      ),
      api.mutation('DisconnectGoogleCalendar', () =>
        HttpResponse.json({ errors: [{ message: 'nope' }] }),
      ),
    );
    const { user, section } = await openGoogleTab();
    expect(await within(section).findByText('Token expired')).toBeVisible();
    await user.click(within(section).getByRole('button', { name: /Stop adding interviews/ }));
    expect(await within(section).findAllByRole('alert')).toHaveLength(2);
  });

  it('offers nothing when the server has no Google set up', async () => {
    gmail.accounts = [{ ...ACCOUNT }];
    gmail.configured = false;
    const { section } = await openGoogleTab();
    await within(section).findByText('me@gmail.com');
    expect(within(section).queryByRole('link', { name: /Add Google Calendar/ })).toBeNull();
  });

  it.each([
    ['connected', 'status', 'Google Calendar connected. Your upcoming interviews are in it now.'],
    ['denied', 'alert', 'You did not allow access, so nothing was connected.'],
  ])('says how Google came back (%s) and clears the address', async (value, role, text) => {
    window.history.replaceState(null, '', `/settings?calendar=${value}`);
    const { section } = await openGoogleTab();
    expect(await within(section).findByText(text)).toHaveAttribute('role', role);
    expect(window.location.search).toBe('');
  });
});
