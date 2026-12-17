import type { AppSettings } from '@jobsearch/data';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Linking, Share } from 'react-native';
import { fakeApi, user } from '../../test/fakeApi';
import { pickFromMenu } from '../../test/menu';
import { renderApp } from '../../test/render';
import { AdminScreen } from './AdminScreen';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(() => Promise.resolve(true)) }));

afterEach(() => {
  jest.restoreAllMocks();
});

const OVERVIEW = {
  users: 12,
  newThisWeek: 2,
  activeThisWeek: 5,
  withJobKey: 4,
  importsToday: 9,
  jobsAddedToday: 30,
  jobsRemovedLastNight: 1,
  week: [],
  health: [
    { service: 'DATABASE', state: 'OK', offInEnv: false, nextRunAt: null },
    { service: 'PDF_MAKER', state: 'DOWN', offInEnv: false, nextRunAt: null },
  ],
};
const pool = (free: number) => ({
  free,
  assigned: 2,
  empty: 1,
  limit: 500,
  autoApprove: false,
  waitHours: 0,
  keys: [],
  requests: [{ id: 7, name: 'Bob', email: 'bob@example.com', createdAt: '2026-12-12T08:00:00Z' }],
});
const SETTINGS: AppSettings = {
  signupMode: 'INVITE',
  dailyCreditCap: 100,
  maxSavedSearches: 5,
  schedulerOn: true,
  stillOpenOn: true,
  aiScoreOn: true,
  poolAutoApprove: false,
  poolKeyLimit: 500,
  poolWaitHours: 0,
  peopleRollout: 'ADMINS',
  outreachRollout: 'ADMINS',
  gmailSendRollout: 'OFF',
  aiRunningPerUser: 2,
  waitingJobsPerUser: 20,
  schedulerOffInEnv: false,
  stillOpenOffInEnv: true,
  peopleLocked: true,
};
const bob = {
  id: 2,
  name: 'Bob',
  email: 'bob@example.com',
  role: 'USER',
  joinedAt: '2026-12-01T08:00:00.000Z',
  lastSeenAt: null,
  disabled: false,
  hasJobKey: false,
  importsThisMonth: 3,
  peopleAllowed: false,
  peopleAllowedAt: null,
  peopleAllowedByName: null,
};
const me = { ...bob, id: 1, name: 'Ada', email: 'ada@example.com', role: 'ADMIN' };

/** The answers every panel's menu needs, plus the ones a test adds. */
function api(over: Parameters<typeof fakeApi>[0] = {}) {
  return fakeApi({
    Me: () => ({ data: { me: { ...user, role: 'ADMIN' } } }),
    AdminOverview: () => ({ data: { adminOverview: OVERVIEW } }),
    KeyPool: () => ({ data: { keyPool: pool(1) } }),
    AdminQueues: () => ({
      data: {
        adminQueues: {
          driver: 'bullmq',
          redisOk: true,
          redisMemory: null,
          lagSeconds: 4,
          workers: 0,
          lastBeatAt: null,
          alarm: true,
          queues: [
            { queue: 'ai', waiting: 1, running: 2, delayed: 0, failed: 1 },
            { queue: 'other', waiting: 0, running: 0, delayed: 0, failed: 0 },
          ],
          failed: [
            {
              id: 9,
              kind: 'APPLY_KIT',
              queue: 'ai',
              code: 'KEY_REFUSED',
              failedAt: '2026-12-15T08:00:00Z',
            },
          ],
        },
      },
    }),
    AdminConversations: () => ({
      data: {
        adminConversations: [
          {
            userId: 2,
            name: 'Bob',
            email: 'bob@example.com',
            lastBody: 'Hello?',
            lastFromAdmin: false,
            lastAt: '2026-12-15T08:00:00Z',
            unread: 2,
          },
        ],
      },
    }),
    AppSettings: () => ({ data: { appSettings: SETTINGS } }),
    AdminUsers: () => ({ data: { adminUsers: [me, bob] } }),
    ...over,
  });
}

describe('AdminScreen', () => {
  it('starts on Overview with counts and server health, and shows what waits in the menu', async () => {
    api();
    await renderApp(<AdminScreen />);
    expect(await screen.findByText('Users')).toBeOnTheScreen();
    expect(screen.getByText('12')).toBeOnTheScreen();
    expect(screen.getByText('PDF maker')).toBeOnTheScreen();
    expect(screen.getByText('Not reachable')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Admin: Overview' }));
    // Key requests, unread messages and given-up jobs show as counts.
    // Overview's "jobs removed" is 1 too; the menu adds key requests and given-up jobs.
    expect(await screen.findAllByText('1')).toHaveLength(3);
  });

  it('lends or refuses a key in Key pool', async () => {
    const calls = api({
      ApproveKeyRequest: () => ({ data: { approveKeyRequest: pool(0) } }),
      DenyKeyRequest: () => ({ errors: [{ message: 'Already answered.' }] }),
    });
    await renderApp(<AdminScreen />);
    await screen.findByText('Users');
    await pickFromMenu('Admin', 'Key pool');
    expect(await screen.findByText('1 free key in the pool.')).toBeOnTheScreen();
    expect(screen.getByText('Lent keys')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Lend Bob a key' }));
    await waitFor(() => {
      expect(calls).toContainEqual({ operation: 'ApproveKeyRequest', variables: { id: 7 } });
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Say no to Bob' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Already answered/);
  });

  it('finds users and makes one admin or switches one off', async () => {
    const calls = api({
      SetUserRole: () => ({ data: { setUserRole: { ...bob, role: 'ADMIN' } } }),
      SetUserDisabled: () => ({ errors: [{ message: 'Not allowed.' }] }),
    });
    await renderApp(<AdminScreen />);
    await screen.findByText('Users');
    await pickFromMenu('Admin', 'Users');
    expect(await screen.findByText('Users (2)')).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText('Find a user'), 'zzz');
    expect(screen.getByText('No user matches.')).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText('Find a user'), 'bob');
    await fireEvent.press(screen.getByRole('button', { name: 'Make admin' }));
    await waitFor(() => {
      expect(calls).toContainEqual({
        operation: 'SetUserRole',
        variables: { input: { userId: 2, role: 'ADMIN' } },
      });
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Switch off' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Not allowed/);
  });

  it('changes who can sign up and shares, makes or cancels invite links', async () => {
    const share = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    const calls = api({
      UpdateAppSettings: () => ({
        data: { updateAppSettings: { ...SETTINGS, signupMode: 'OPEN' } },
      }),
      Invites: () => ({
        data: {
          invites: [
            {
              id: 3,
              token: 'abcdef123456',
              createdAt: '2026-12-01T08:00:00Z',
              expiresAt: null,
              maxUses: 1,
              uses: 0,
              state: 'ACTIVE',
            },
          ],
        },
      }),
      CreateInvite: () => ({ errors: [{ message: 'Too many links.' }] }),
      CancelInvite: () => ({ data: { cancelInvite: true } }),
    });
    await renderApp(<AdminScreen />);
    await screen.findByText('Users');
    await pickFromMenu('Admin', 'Sign-up & access');
    await fireEvent.press(await screen.findByRole('radio', { name: 'Open to everyone' }));
    await waitFor(() => {
      expect(calls).toContainEqual({
        operation: 'UpdateAppSettings',
        variables: { input: { signupMode: 'OPEN' } },
      });
    });
    expect(screen.getByText('0 of 1')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Copy link 123456' }));
    expect(share).toHaveBeenCalledWith({
      message: expect.stringMatching(/\/signup\?invite=abcdef123456$/) as string,
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel link 123456' }));
    await waitFor(() => {
      expect(calls).toContainEqual({ operation: 'CancelInvite', variables: { id: 3 } });
    });
    await fireEvent.press(screen.getByRole('button', { name: '+ New invite link' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Too many links/);
  });

  it('reads a conversation and answers it', async () => {
    const calls = api({
      AdminConversation: () => ({
        data: {
          adminConversation: [
            {
              id: 1,
              fromAdmin: false,
              authorName: '',
              topic: 'QUESTION',
              body: 'Hello?',
              createdAt: '2026-12-15T08:00:00Z',
            },
            {
              id: 2,
              fromAdmin: true,
              authorName: '',
              topic: null,
              body: 'Hi Bob',
              createdAt: '2026-12-15T09:00:00Z',
            },
          ],
        },
      }),
      ReplyMessage: () => ({ errors: [{ message: 'Could not send.' }] }),
    });
    await renderApp(<AdminScreen />);
    await screen.findByText('Users');
    await pickFromMenu('Admin', 'Messages');
    expect(await screen.findByText('2 new')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Conversation with Bob' }));
    expect(await screen.findByText('Hi Bob')).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText('Your answer to Bob'), 'On it');
    await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Could not send/);
    expect(calls).toContainEqual({
      operation: 'ReplyMessage',
      variables: { input: { userId: 2, body: 'On it' } },
    });
    await fireEvent.press(screen.getByRole('button', { name: 'All messages' }));
    expect(await screen.findByText('Conversations')).toBeOnTheScreen();
  });

  it('shows the queues and retries or removes a given-up job', async () => {
    const calls = api({
      RetryFailedJob: () => ({ data: { retryFailedJob: true } }),
      RemoveFailedJob: () => ({ errors: [{ message: 'Gone already.' }] }),
    });
    await renderApp(<AdminScreen />);
    await screen.findByText('Users');
    await pickFromMenu('Admin', 'Queues');
    expect(await screen.findByText(/No worker has checked in/)).toBeOnTheScreen();
    expect(screen.getByText('AI')).toBeOnTheScreen();
    expect(screen.getByText('other')).toBeOnTheScreen();
    expect(screen.getByText('APPLY_KIT · KEY_REFUSED')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again from the start' }));
    await waitFor(() => {
      expect(calls).toContainEqual({ operation: 'RetryFailedJob', variables: { id: 9 } });
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Remove this job' }));
    expect(await screen.findByText(/Gone already/)).toBeOnTheScreen();
  });

  it('saves a limit and a switch', async () => {
    const calls = api({
      UpdateAppSettings: () => ({ data: { updateAppSettings: SETTINGS } }),
    });
    await renderApp(<AdminScreen />);
    await screen.findByText('Users');
    await pickFromMenu('Admin', 'Limits');
    const max = await screen.findByLabelText('Most saved searches per user');
    await fireEvent.changeText(max, '8');
    await fireEvent.press(
      screen.getByRole('button', { name: 'Save Most saved searches per user' }),
    );
    await waitFor(() => {
      expect(calls).toContainEqual({
        operation: 'UpdateAppSettings',
        variables: { input: { maxSavedSearches: 8 } },
      });
    });
    await fireEvent(screen.getByLabelText('Run scheduled searches'), 'valueChange', false);
    await waitFor(() => {
      expect(calls).toContainEqual({
        operation: 'UpdateAppSettings',
        variables: { input: { schedulerOn: false } },
      });
    });
    await fireEvent(screen.getByLabelText('AI score tab'), 'valueChange', false);
    await waitFor(() => {
      expect(calls).toContainEqual({
        operation: 'UpdateAppSettings',
        variables: { input: { aiScoreOn: false } },
      });
    });
    expect(screen.getAllByText(/Switched off in the server/)).toHaveLength(1);
  });

  it('sets the People rollout, keeps locked steps out, and allows an account', async () => {
    const calls = api({
      UpdateAppSettings: () => ({ data: { updateAppSettings: SETTINGS } }),
      AdminGmailSending: () => ({
        data: { adminGmailSending: { usersAllowed: 1, sentToday: 4, unknown: 0 } },
      }),
      SetPeopleAllowed: () => ({ data: { setPeopleAllowed: { ...bob, peopleAllowed: true } } }),
    });
    await renderApp(<AdminScreen />);
    await screen.findByText('Users');
    await pickFromMenu('Admin', 'People');
    expect(await screen.findByText('Emails sent today, all users')).toBeOnTheScreen();
    expect(screen.queryAllByRole('radio', { name: 'Everyone' })).toHaveLength(0);
    await fireEvent.press(screen.getAllByRole('radio', { name: 'Admins + chosen' })[0]!);
    await waitFor(() => {
      expect(calls).toContainEqual({
        operation: 'UpdateAppSettings',
        variables: { input: { peopleRollout: 'ALLOWLIST' } },
      });
    });
    await fireEvent(await screen.findByLabelText('Bob'), 'valueChange', true);
    await waitFor(() => {
      expect(calls).toContainEqual({
        operation: 'SetPeopleAllowed',
        variables: { input: { userId: 2, allowed: true } },
      });
    });
  });

  it('opens the key pool on the website', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    api();
    await renderApp(<AdminScreen />);
    await screen.findByText('Users');
    await pickFromMenu('Admin', 'Key pool');
    await fireEvent.press(await screen.findByRole('button', { name: 'Open on the web' }));
    expect(open).toHaveBeenCalledWith(expect.stringMatching(/\/admin\?tab=keys$/));
  });
});
