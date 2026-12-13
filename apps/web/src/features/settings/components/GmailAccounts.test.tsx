import {
  API_URL,
  GMAIL_CONNECT_URL,
  GMAIL_DRAFTS_CONNECT_URL,
  GMAIL_SEND_CONNECT_URL,
} from '@jobsearch/data';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse } from 'msw';
import { renderWithData } from '../../profile/test/render';
import { alertJobs, api, gmail, ME, requests, server } from '../../profile/test/server';
import { SettingsPage } from '../SettingsPage';

const ACCOUNT = {
  id: 1,
  email: 'me@gmail.com',
  connectedAt: '2026-11-01T08:00:00.000Z',
  lastSyncAt: null,
  lastError: null,
  sendGrantedAt: null as string | null,
  draftGrantedAt: null as string | null,
};

async function openGmailTab() {
  const user = userEvent.setup();
  renderWithData(<SettingsPage />);
  await user.click(screen.getByRole('tab', { name: 'Gmail & Calendar' }));
  return { user, section: await screen.findByRole('region', { name: 'Email' }) };
}

describe('Gmail accounts in Settings', () => {
  it('offers to connect the first account, through the API', async () => {
    const { section } = await openGmailTab();
    expect(await within(section).findByText('No Gmail account connected yet.')).toBeVisible();
    const link = within(section).getByRole('link', { name: 'Connect Gmail' });
    expect(link).toHaveAttribute('href', GMAIL_CONNECT_URL);
    expect(GMAIL_CONNECT_URL).toBe(`${API_URL.replace(/\/graphql\/?$/, '')}/gmail/connect`);
  });

  it('moves jobs by itself on clear emails until you turn it off', async () => {
    gmail.accounts = [ACCOUNT];
    const { user, section } = await openGmailTab();
    const box = await within(section).findByRole('checkbox', {
      name: /Move jobs by themselves when an email is clear/,
    });
    expect(box).toBeChecked();
    await user.click(box);
    expect(await within(section).findByText('Saved.')).toBeVisible();
    expect(requests).toContainEqual({ operation: 'SetMailAutoStatus', variables: { on: false } });
  });

  it('adds jobs from job alert emails once you switch it on, with a chip per sender', async () => {
    gmail.accounts = [ACCOUNT];
    const { user, section } = await openGmailTab();
    const box = await within(section).findByRole('checkbox', {
      name: /Add jobs from job alert emails/,
    });
    expect(box).not.toBeChecked();
    expect(within(section).queryByRole('group', { name: 'Alert senders' })).not.toBeInTheDocument();
    await user.click(box);
    expect(requests).toContainEqual({ operation: 'SetAlertJobs', variables: { on: true } });
    const senders = await within(section).findByRole('group', { name: 'Alert senders' });
    const stepstone = within(senders).getByRole('checkbox', {
      name: 'Read StepStone alert emails',
    });
    expect(stepstone).toBeChecked();
    expect(within(senders).getByText('StepStone · 9')).toBeVisible();
    await user.click(stepstone);
    expect(requests).toContainEqual({
      operation: 'SetAlertSender',
      variables: { board: 'stepstone', on: false },
    });
    await user.click(within(section).getByRole('button', { name: 'Check alert emails now' }));
    expect(
      await within(section).findByText(
        '3 alert emails: 5 jobs added, 4 complete, 1 skipped by your rules.',
      ),
    ).toBeVisible();
  });

  it('keeps job alert emails switched on from before', async () => {
    gmail.accounts = [ACCOUNT];
    alertJobs.on = true;
    const { section } = await openGmailTab();
    expect(
      await within(section).findByRole('checkbox', { name: /Add jobs from job alert emails/ }),
    ).toBeChecked();
    expect(within(section).getByRole('group', { name: 'Alert senders' })).toBeVisible();
    const reminder = within(section).getByRole('checkbox', {
      name: /Remind me at 8:00 about jobs that need one click/,
    });
    expect(reminder).toBeChecked();
    await userEvent.click(reminder);
    expect(requests).toContainEqual({
      operation: 'SetAlertChromeReminder',
      variables: { on: false },
    });
  });

  it('lists several accounts and offers another one, without a Check now (that is on the Tracker)', async () => {
    gmail.accounts = [ACCOUNT, { ...ACCOUNT, id: 2, email: 'work@gmail.com' }];
    const { section } = await openGmailTab();
    expect(await within(section).findByText('me@gmail.com')).toBeVisible();
    expect(within(section).getByText('work@gmail.com')).toBeVisible();
    expect(within(section).getAllByText('Not checked yet')).toHaveLength(2);
    expect(
      within(section).getByRole('link', { name: 'Connect another Gmail account' }),
    ).toBeVisible();
    expect(within(section).queryByRole('button', { name: /Check/ })).not.toBeInTheDocument();
  });

  it('tells a normal user only that Gmail is not available, without the .env names', async () => {
    gmail.configured = false;
    const { section } = await openGmailTab();
    expect(
      await within(section).findByText('Gmail is not available on this server yet.'),
    ).toBeVisible();
    expect(within(section).queryByText(/GOOGLE_CLIENT_ID/)).not.toBeInTheDocument();
    expect(within(section).queryByRole('link', { name: 'Connect Gmail' })).not.toBeInTheDocument();
  });

  it('tells an admin how to set Gmail up', async () => {
    gmail.configured = false;
    server.use(
      api.query('Me', () => HttpResponse.json({ data: { me: { ...ME, role: 'ADMIN' } } })),
    );
    const { section } = await openGmailTab();
    expect(
      await within(section).findByText(/Gmail is not set up on this server yet/),
    ).toBeVisible();
  });

  it('shows the reason when an account could not be read', async () => {
    gmail.accounts = [{ ...ACCOUNT, lastError: 'Access was revoked. Connect this account again.' }];
    const { section } = await openGmailTab();
    expect(await within(section).findByRole('alert')).toHaveTextContent('Access was revoked');
  });

  it('disconnects an account', async () => {
    gmail.accounts = [{ ...ACCOUNT }];
    const { user, section } = await openGmailTab();
    await user.click(
      await within(section).findByRole('button', { name: 'Disconnect me@gmail.com' }),
    );
    expect(requests).toContainEqual({ operation: 'DisconnectGmail', variables: { id: 1 } });
    expect(await within(section).findByText('No Gmail account connected yet.')).toBeVisible();
  });

  it("opens the Gmail tab with the result after Google's sign-in", async () => {
    window.history.replaceState(null, '', '/settings?gmail=connected');
    renderWithData(<SettingsPage />);
    expect(
      await screen.findByRole('tab', { name: 'Gmail & Calendar', selected: true }),
    ).toBeVisible();
    expect(await screen.findByRole('status')).toHaveTextContent('Gmail account connected.');
  });

  it('explains a refusal', async () => {
    window.history.replaceState(null, '', '/settings?gmail=denied');
    renderWithData(<SettingsPage />);
    expect(await screen.findByRole('alert')).toHaveTextContent('You did not allow access');
  });

  it('shows the section in German', async () => {
    const user = userEvent.setup();
    renderWithData(<SettingsPage />, 'de');
    await user.click(screen.getByRole('tab', { name: 'Gmail & Kalender' }));
    const section = await screen.findByRole('region', { name: 'E-Mail' });
    expect(await within(section).findByText('Noch kein Gmail-Konto verbunden.')).toBeVisible();
  });

  it('hides sending until an admin turns it on', async () => {
    gmail.accounts = [{ ...ACCOUNT }];
    const { section } = await openGmailTab();
    expect(await within(section).findByText('me@gmail.com')).toBeVisible();
    expect(within(section).queryByText('Reading only')).not.toBeInTheDocument();
    expect(within(section).queryByRole('link', { name: /Allow sending/ })).not.toBeInTheDocument();
  });

  it('asks Google for sending per address, and stops it again', async () => {
    gmail.sending = true;
    gmail.accounts = [
      { ...ACCOUNT },
      { ...ACCOUNT, id: 2, email: 'work@gmail.com', sendGrantedAt: '2026-12-07T08:00:00.000Z' },
    ];
    const { user, section } = await openGmailTab();
    const allow = await within(section).findByRole('link', {
      name: 'Allow sending from me@gmail.com',
    });
    expect(allow).toHaveAttribute('href', GMAIL_SEND_CONNECT_URL);
    expect(within(section).getByText('Reading only')).toBeVisible();
    expect(within(section).getByText('Sending allowed')).toBeVisible();
    expect(within(section).getByText(/Today: 3 \/ 20\./)).toBeVisible();

    await user.click(
      within(section).getByRole('button', { name: 'Stop sending from work@gmail.com' }),
    );
    expect(requests).toContainEqual({ operation: 'StopGmailSending', variables: { id: 2 } });
    expect(
      await within(section).findByRole('link', { name: 'Allow sending from work@gmail.com' }),
    ).toBeVisible();
  });

  it.each([
    ['connected', 'Sending allowed. You can now send checked messages from this address.'],
    ['off', 'Gmail sending is not turned on for you yet. An admin can turn it on.'],
  ])('tells what Allow sending did (%s) and clears the address', async (result, text) => {
    window.history.replaceState(null, '', `/settings?gmailSend=${result}`);
    const { section } = await openGmailTab();
    expect(await within(section).findByText(text)).toBeVisible();
    expect(window.location.search).toBe('');
  });
});

describe('Follow-up drafts in Settings', () => {
  it('asks Google for drafts per address, and stops them again', async () => {
    gmail.accounts = [
      { ...ACCOUNT },
      { ...ACCOUNT, id: 2, email: 'work@gmail.com', draftGrantedAt: '2026-12-13T08:00:00.000Z' },
    ];
    const { user, section } = await openGmailTab();
    const allow = await within(section).findByRole('link', {
      name: 'Allow follow-up drafts in me@gmail.com',
    });
    expect(allow).toHaveAttribute('href', GMAIL_DRAFTS_CONNECT_URL);
    expect(within(section).getByText('Follow-up drafts')).toBeVisible();

    await user.click(
      within(section).getByRole('button', { name: 'Stop follow-up drafts in work@gmail.com' }),
    );
    expect(requests).toContainEqual({ operation: 'StopGmailDrafts', variables: { id: 2 } });
    expect(
      await within(section).findByRole('link', {
        name: 'Allow follow-up drafts in work@gmail.com',
      }),
    ).toBeVisible();
  });

  it('shows when stopping fails', async () => {
    gmail.accounts = [{ ...ACCOUNT, draftGrantedAt: '2026-12-13T08:00:00.000Z' }];
    server.use(
      api.mutation('StopGmailDrafts', () => HttpResponse.json({ errors: [{ message: 'nope' }] })),
    );
    const { user, section } = await openGmailTab();
    await user.click(
      await within(section).findByRole('button', { name: 'Stop follow-up drafts in me@gmail.com' }),
    );
    expect(await within(section).findByRole('alert')).toBeVisible();
  });

  it.each([
    [
      'connected',
      'Drafts allowed. Follow-up emails will wait in your Gmail Drafts 7 days after you apply.',
    ],
    [
      'not-connected',
      'Connect this address for reading first, then allow drafts. At Google, pick an address you already connected.',
    ],
  ])('tells what Allow drafts did (%s) and clears the address', async (result, text) => {
    window.history.replaceState(null, '', `/settings?gmailDrafts=${result}`);
    const { section } = await openGmailTab();
    expect(await within(section).findByText(text)).toBeVisible();
    expect(window.location.search).toBe('');
  });
});
