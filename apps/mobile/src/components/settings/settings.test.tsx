import type { ApiKey } from '@jobsearch/data';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Linking } from 'react-native';
import { fakeApi, profile, user } from '../../test/fakeApi';
import { renderApp } from '../../test/render';
import { GoogleReturn, resultKey } from './GoogleReturn';
import { SettingsScreen } from './SettingsScreen';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn() } }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(() => Promise.resolve(true)) }));

afterEach(() => {
  jest.restoreAllMocks();
  jest.mocked(router.replace).mockClear();
});

const KEY: ApiKey = {
  kind: 'ANTHROPIC',
  last4: 'a9F2',
  model: null,
  credits: null,
  updatedAt: '2026-12-01T08:00:00.000Z',
};
const CLEANUP = {
  days: 7,
  skippedDays: 60,
  lastRunAt: null,
  lastRemoved: null,
  dueTonight: 3,
  waitsForWarning: false,
};

/** Everything Settings loads, each overridable. */
function settings(over: Parameters<typeof fakeApi>[0] = {}) {
  return fakeApi({
    Me: () => ({ data: { me: { ...user, aiProvider: 'ANTHROPIC' } } }),
    MyApiKeys: () => ({ data: { myApiKeys: [KEY] } }),
    MyPoolKey: () => ({
      data: {
        myPoolKey: {
          state: 'APPROVED',
          limit: 500,
          used: 0,
          note: null,
          askAgainAt: null,
          poolEmpty: false,
        },
      },
    }),
    GmailStatus: () => ({
      data: {
        gmailStatus: {
          configured: true,
          accounts: [
            {
              id: 3,
              email: 'ada@gmail.com',
              connectedAt: '2026-12-01T08:00:00.000Z',
              lastSyncAt: null,
              lastError: 'Token expired',
              sendGrantedAt: null,
              draftGrantedAt: null,
            },
          ],
        },
      },
    }),
    GoogleCalendar: () => ({
      data: { googleCalendar: { configured: true, email: null, lastError: null } },
    }),
    MyProfile: () => ({ data: { myProfile: profile() } }),
    JobCleanup: () => ({ data: { jobCleanup: CLEANUP } }),
    ...over,
  });
}

describe('API keys', () => {
  it('shows saved keys by their last 4 characters and the lent key', async () => {
    settings();
    await renderApp(<SettingsScreen />);
    expect(await screen.findByText('Saved: ends in a9F2')).toBeOnTheScreen();
    expect(
      screen.getByText(/lent JobsPipe key from the key pool \(500 credits\)/),
    ).toBeOnTheScreen();
    expect(screen.getAllByText('No key saved')).toHaveLength(9);
  });

  it('lists The Jobs API first, with what is left of the plan this month', async () => {
    settings({
      MyApiKeys: () => ({
        data: {
          myApiKeys: [
            { ...KEY, kind: 'THEJOBSAPI', last4: 'tj42', credits: 8420, requestsLeft: 4960 },
          ],
        },
      }),
    });
    await renderApp(<SettingsScreen />);
    expect(await screen.findByText('Saved: ends in tj42')).toBeOnTheScreen();
    expect(screen.getByText('8,420 jobs and 4,960 requests left this month')).toBeOnTheScreen();
    expect(
      screen.getAllByText(/^(The Jobs API|JobsPipe)$/).map((n) => String(n.props.children)),
    ).toEqual(['The Jobs API', 'JobsPipe']);
  });

  it('opens the page where you get a key, for each key not saved yet', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    settings();
    await renderApp(<SettingsScreen />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Get a free Gemini key' }));
    expect(open).toHaveBeenCalledWith('https://aistudio.google.com/apikey');
    // The saved Claude key shows no link until you press Change.
    expect(screen.queryByRole('button', { name: 'Get a Claude key' })).toBeNull();
  });

  it('adds a key, and cancels another', async () => {
    const calls = settings({ SaveApiKey: () => ({ data: { saveApiKey: KEY } }) });
    await renderApp(<SettingsScreen />);
    const add = await screen.findAllByRole('button', { name: 'Add key' });
    await fireEvent.press(add[1]!);
    await fireEvent.changeText(screen.getByLabelText('JobsPipe key'), ' jp_123 ');
    await fireEvent.press(screen.getByRole('button', { name: 'Save the JobsPipe key' }));
    await waitFor(() => {
      expect(calls).toContainEqual({
        operation: 'SaveApiKey',
        variables: { input: { kind: 'JOBHUNTER', value: 'jp_123' } },
      });
    });
    await waitFor(() => {
      expect(screen.queryByLabelText('JobsPipe key')).not.toBeOnTheScreen();
    });

    await fireEvent.press(screen.getByRole('button', { name: 'Change' }));
    expect(screen.getByLabelText('Claude key')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByLabelText('Claude key')).not.toBeOnTheScreen();
  });

  it('deletes a key and shows a failure', async () => {
    const calls = settings({ DeleteApiKey: () => ({ errors: [{ message: 'Try later.' }] }) });
    await renderApp(<SettingsScreen />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Delete the Claude key' }));
    expect(await screen.findByText(/Try later/)).toBeOnTheScreen();
    expect(calls).toContainEqual({ operation: 'DeleteApiKey', variables: { kind: 'ANTHROPIC' } });
  });
});

describe('AI, alerts, clean-up and language', () => {
  it('picks the AI and the language', async () => {
    const calls = settings({
      SetAiProvider: () => ({ data: { setAiProvider: { ...user, aiProvider: 'GEMINI' } } }),
      SetLocale: () => ({ data: { setLocale: { ...user, locale: 'de' } } }),
    });
    await renderApp(<SettingsScreen />);
    expect(await screen.findByRole('radio', { name: 'Claude' })).toBeChecked();
    await fireEvent.press(screen.getByRole('radio', { name: 'Gemini' }));
    await waitFor(() => {
      expect(calls).toContainEqual({
        operation: 'SetAiProvider',
        variables: { provider: 'GEMINI' },
      });
    });
    await fireEvent.press(screen.getByRole('radio', { name: 'Deutsch' }));
    await waitFor(() => {
      expect(calls).toContainEqual({ operation: 'SetLocale', variables: { locale: 'de' } });
    });
  });

  it('picks a backup AI among the other AIs with a key', async () => {
    const calls = settings({
      MyApiKeys: () => ({
        data: { myApiKeys: [KEY, { ...KEY, kind: 'NOVA', last4: 'n0va' }] },
      }),
      SetAiBackup: () => ({ data: { setAiBackup: { ...user, aiBackup: 'NOVA' } } }),
    });
    await renderApp(<SettingsScreen />);
    expect(await screen.findByText('Backup AI')).toBeOnTheScreen();
    // Off, and Nova (has a key); not Claude, the main AI, and not Gemini (no key).
    expect(screen.getAllByRole('radio', { name: 'Off' })[0]).toBeChecked();
    expect(screen.queryAllByRole('radio', { name: 'Amazon Nova' })).toHaveLength(2);
    await fireEvent.press(screen.getAllByRole('radio', { name: 'Amazon Nova' })[1]!);
    await waitFor(() => {
      expect(calls).toContainEqual({ operation: 'SetAiBackup', variables: { provider: 'NOVA' } });
    });
  });

  it('turns the alerts on and off', async () => {
    const calls = settings({
      UpdateNotificationSettings: () => ({
        data: { updateNotificationSettings: profile({ notifyNewMatches: false }) },
      }),
      SetBriefing: () => ({ data: { setBriefing: true } }),
      SetWeeklyReport: () => ({ errors: [{ message: 'Weekly failed.' }] }),
    });
    await renderApp(<SettingsScreen />);
    await fireEvent(await screen.findByLabelText('New jobs that fit me'), 'valueChange', false);
    await fireEvent(screen.getByLabelText('Morning briefing'), 'valueChange', true);
    await fireEvent(screen.getByLabelText('Weekly report'), 'valueChange', false);
    await waitFor(() => {
      expect(calls).toContainEqual({
        operation: 'UpdateNotificationSettings',
        variables: { input: { notifyNewMatches: false, matchFitMin: 70 } },
      });
    });
    expect(calls).toContainEqual({
      operation: 'SetBriefing',
      variables: { input: { on: true, at: '08:00' } },
    });
    expect(await screen.findByText(/Weekly failed/)).toBeOnTheScreen();
  });

  it('changes the clean-up days', async () => {
    const calls = settings({
      SetJobCleanup: ({ input }) => ({
        data: { setJobCleanup: { ...CLEANUP, ...(input as object) } },
      }),
    });
    await renderApp(<SettingsScreen />);
    expect(await screen.findByText('3 jobs leave tonight.')).toBeOnTheScreen();
    await fireEvent.press(screen.getAllByRole('radio', { name: '30 days' })[0]!);
    await waitFor(() => {
      expect(calls).toContainEqual({
        operation: 'SetJobCleanup',
        variables: { input: { days: 30, skippedDays: 60 } },
      });
    });
    await waitFor(() => {
      expect(screen.getByRole('radio', { name: 'Never' })).toBeEnabled();
    });
    await fireEvent.press(screen.getByRole('radio', { name: 'Never' }));
    await waitFor(() => {
      expect(screen.getByRole('radio', { name: 'Never' })).toBeChecked();
    });
    await fireEvent.press(screen.getByRole('radio', { name: 'Off' }));
    await waitFor(() => {
      expect(calls).toContainEqual({
        operation: 'SetJobCleanup',
        variables: { input: { days: null, skippedDays: null } },
      });
    });
    await waitFor(() => {
      expect(screen.queryByText(/leave tonight/)).not.toBeOnTheScreen();
    });
  });
});

describe('No reply', () => {
  it('moves quiet applications by itself until you switch it off', async () => {
    const calls = settings({ SetAutoNoReply: () => ({ data: { setAutoNoReply: false } }) });
    await renderApp(<SettingsScreen />);
    const box = await screen.findByLabelText('Move quiet applications to No reply');
    await fireEvent(box, 'valueChange', false);
    await waitFor(() => {
      expect(calls).toContainEqual({ operation: 'SetAutoNoReply', variables: { on: false } });
    });
  });
});

describe('Follow-up drafts', () => {
  const account = {
    id: 3,
    email: 'ada@gmail.com',
    connectedAt: '2026-12-01T08:00:00.000Z',
    lastSyncAt: null,
    lastError: null,
    sendGrantedAt: null,
  };

  it('opens Google to allow drafts', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const calls = settings({
      GoogleConnectUrl: () => ({ data: { googleConnectUrl: 'https://google.test/drafts' } }),
    });
    await renderApp(<SettingsScreen />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Allow drafts' }));
    await waitFor(() => {
      expect(open).toHaveBeenCalledWith('https://google.test/drafts');
    });
    expect(calls).toContainEqual({
      operation: 'GoogleConnectUrl',
      variables: { calendar: false, drafts: true },
    });
  });

  it('stops drafts in an address, and shows a failure', async () => {
    const calls = settings({
      GmailStatus: () => ({
        data: {
          gmailStatus: {
            configured: true,
            accounts: [{ ...account, draftGrantedAt: '2026-12-13T08:00:00.000Z' }],
          },
        },
      }),
      StopGmailDrafts: () => ({ errors: [{ message: 'Drafts failed.' }] }),
    });
    await renderApp(<SettingsScreen />);
    expect(await screen.findByText('Follow-up drafts are on')).toBeOnTheScreen();
    await fireEvent.press(
      screen.getByRole('button', { name: 'Stop follow-up drafts in ada@gmail.com' }),
    );
    await waitFor(() => {
      expect(calls).toContainEqual({ operation: 'StopGmailDrafts', variables: { id: 3 } });
    });
    expect(await screen.findByText(/Drafts failed/)).toBeOnTheScreen();
  });
});

describe('Gmail and Calendar', () => {
  it('opens Google to connect Gmail or Calendar, and removes an account', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    open.mockClear();
    const calls = settings({
      GoogleConnectUrl: ({ calendar }) => ({
        data: {
          googleConnectUrl: calendar ? 'https://google.test/cal' : 'https://google.test/mail',
        },
      }),
      DisconnectGmail: () => ({ data: { disconnectGmail: true } }),
    });
    await renderApp(<SettingsScreen />);
    expect(await screen.findByText('Token expired')).toBeOnTheScreen();
    // First what each permission is for; "Not now" closes it, Continue goes to Google.
    await fireEvent.press(screen.getByRole('button', { name: 'Connect another Gmail' }));
    expect(screen.getByText('How we use your Google account')).toBeOnTheScreen();
    expect(screen.getByText('Drafts and sending')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Not now' }));
    expect(screen.queryByText('How we use your Google account')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Connect another Gmail' }));
    expect(open).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Continue with Google' }));
    await waitFor(() => {
      expect(open).toHaveBeenCalledWith('https://google.test/mail');
    });
    // Calendar is not on yet: the account row offers it, with no section of its own.
    expect(screen.queryByText('Google Calendar')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Add Calendar' }));
    await waitFor(() => {
      expect(open).toHaveBeenCalledWith('https://google.test/cal');
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Remove ada@gmail.com' }));
    await waitFor(() => {
      expect(calls).toContainEqual({ operation: 'DisconnectGmail', variables: { id: 3 } });
    });
  });

  it('removes a connected calendar, and opens nothing when Google says no page', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    // Linking.openURL is already a mock in tests: forget the calls of the test before.
    open.mockClear();
    const calls = settings({
      GmailStatus: () => ({ data: { gmailStatus: { configured: true, accounts: [] } } }),
      GoogleCalendar: () => ({
        data: { googleCalendar: { configured: true, email: 'ada@gmail.com', lastError: 'Gone' } },
      }),
      GoogleConnectUrl: () => ({ data: { googleConnectUrl: null } }),
      DisconnectGoogleCalendar: () => ({ data: { disconnectGoogleCalendar: true } }),
    });
    await renderApp(<SettingsScreen />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Continue with Google' }));
    // The calendar's address has no Gmail row, so it gets one of its own.
    expect(screen.getByText('Calendar only')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Stop Google Calendar' }));
    await waitFor(() => {
      expect(calls.map((c) => c.operation)).toContain('DisconnectGoogleCalendar');
    });
    expect(screen.getByText('Gone')).toBeOnTheScreen();
    expect(open).not.toHaveBeenCalled();
  });

  it('shows the gold Calendar chip on the matching row only', async () => {
    settings({
      GmailStatus: () => ({
        data: {
          gmailStatus: {
            configured: true,
            accounts: [
              { id: 3, email: 'ada@gmail.com', lastError: null, draftGrantedAt: null },
              { id: 4, email: 'work@gmail.com', lastError: null, draftGrantedAt: null },
            ],
          },
        },
      }),
      GoogleCalendar: () => ({
        data: { googleCalendar: { configured: true, email: 'work@gmail.com', lastError: null } },
      }),
    });
    await renderApp(<SettingsScreen />);
    expect(
      await screen.findByLabelText('Google Calendar is on for this address'),
    ).toBeOnTheScreen();
    expect(screen.getAllByText('Calendar')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Add Calendar' })).toBeNull();
    expect(screen.queryByText('Calendar only')).toBeNull();
  });

  it('says when Google sign-in is not set up, or could not load', async () => {
    settings({
      GmailStatus: () => ({ data: { gmailStatus: { configured: false, accounts: [] } } }),
    });
    await renderApp(<SettingsScreen />);
    expect(await screen.findByText(/not set up on this server/)).toBeOnTheScreen();
  });

  it('shows the error when the Google status failed', async () => {
    settings({ GmailStatus: () => ({ errors: [{ message: 'Google is down.' }] }) });
    await renderApp(<SettingsScreen />);
    expect(await screen.findByText(/Google is down/)).toBeOnTheScreen();
  });
});

describe('GoogleReturn', () => {
  it('names each result', () => {
    expect(resultKey('connected')).toBe('connected');
    expect(resultKey('denied')).toBe('denied');
    expect(resultKey('not-connected')).toBe('notConnected');
    expect(resultKey('something')).toBe('error');
  });

  it('finishes the sign-in once and goes back to Settings', async () => {
    const calls = fakeApi({
      FinishGoogleConnect: () => ({ data: { finishGoogleConnect: 'connected' } }),
    });
    await renderApp(<GoogleReturn code="abc" state="app.1" />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Connected.');
    expect(calls.filter((c) => c.operation === 'FinishGoogleConnect')).toEqual([
      { operation: 'FinishGoogleConnect', variables: { code: 'abc', state: 'app.1' } },
    ]);
    await fireEvent.press(screen.getByRole('button', { name: 'Back to Settings' }));
    expect(router.replace).toHaveBeenCalledWith('/settings');
  });

  it('says it was canceled when Google sent an error', async () => {
    const calls = fakeApi({});
    await renderApp(<GoogleReturn state="app.1" error="access_denied" />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/canceled/);
    expect(calls.map((c) => c.operation)).not.toContain('FinishGoogleConnect');
  });

  it('shows the error when finishing failed', async () => {
    fakeApi({ FinishGoogleConnect: () => ({ errors: [{ message: 'Log in first.' }] }) });
    await renderApp(<GoogleReturn code="abc" state="app.1" />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/Log in first/);
  });
});
