import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Linking } from 'react-native';
import { fakeApi, notification, user } from '../test/fakeApi';
import { renderApp } from '../test/render';
import { AlertList, draftsLink } from './AlertList';
import { BellButton } from './BellButton';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

afterEach(() => {
  jest.restoreAllMocks();
});

const items = [
  notification({
    id: 2,
    count: 4,
    jobs: [
      { id: '5', title: 'Data Engineer', company: 'HelloFresh', fit: 82 },
      { id: '6', title: 'BI Analyst', company: 'Zalando', fit: 64 },
    ],
  }),
  notification({
    id: 1,
    kind: 'INTERVIEW_SOON',
    at: '2026-11-10T09:30:00.000Z',
    jobs: [{ id: '7', title: 'ML Engineer', company: 'N26', fit: 70 }],
    readAt: '2026-11-08T10:00:00.000Z',
  }),
];

function api(list = items) {
  return fakeApi({
    Me: () => ({ data: { me: user } }),
    Notifications: () => ({
      data: {
        notifications: {
          items: list,
          unread: list.filter((item) => item.readAt === null).length,
        },
      },
    }),
    MarkNotificationsRead: () => ({ data: { markNotificationsRead: 1 } }),
  });
}

describe('AlertList', () => {
  it('shows new jobs and interview reminders, marks them read, and opens a job', async () => {
    const calls = api();
    await renderApp(<AlertList />);
    expect(
      await screen.findByText('4 new jobs fit you from the search “Data jobs”'),
    ).toBeOnTheScreen();
    expect(screen.getByText('Fit 82%')).toBeOnTheScreen();
    expect(screen.getByText('Zalando')).toBeOnTheScreen();
    expect(screen.getByText('2 more in the job list (marked New)')).toBeOnTheScreen();
    expect(screen.getByText(/^Interview soon: /)).toBeOnTheScreen();
    expect(screen.getByText('Practise on the website’s Interview tab.')).toBeOnTheScreen();
    // Only the new one has the red dot.
    expect(screen.getAllByLabelText('unread')).toHaveLength(1);
    await waitFor(() => {
      expect(calls.map((call) => call.operation)).toContain('MarkNotificationsRead');
    });

    await fireEvent.press(screen.getByText('BI Analyst'));
    expect(router.push).toHaveBeenCalledWith('/job/6');
  });

  it('shows Key pool news in one line', async () => {
    api([notification({ id: 3, kind: 'KEY_APPROVED', count: 500, jobs: [] })]);
    await renderApp(<AlertList />);
    expect(
      await screen.findByText(
        'Token request approved. It is already set in your Settings, with a limit of 500 credits.',
      ),
    ).toBeOnTheScreen();
  });

  it('says when a waiting token request comes', async () => {
    api([notification({ id: 3, kind: 'KEY_WAIT', count: 24, jobs: [] })]);
    await renderApp(<AlertList />);
    expect(
      await screen.findByText(
        'Token request received. Please come back in about 24 hours: then your key is set by itself.',
      ),
    ).toBeOnTheScreen();
  });

  it('shows an answer to your message and opens the message window', async () => {
    api([
      notification({ id: 4, kind: 'MESSAGE_REPLY', searchName: 'Sam', jobs: [] }),
      notification({
        id: 5,
        kind: 'MESSAGE_REPLY',
        searchName: '',
        jobs: [],
        readAt: '2026-11-09T09:00:00.000Z',
      }),
    ]);
    await renderApp(<AlertList />);
    await fireEvent.press(await screen.findByText('Sam replied to your message'));
    expect(router.push).toHaveBeenCalledWith('/messages');
    // Without a name, the maker answered.
    expect(screen.getByText('Mohamed Faizel replied to your message')).toBeOnTheScreen();
    expect(screen.getAllByText('Open to read it')).toHaveLength(2);
    // Whole-row notes you can open show no ⓘ.
    expect(screen.queryByLabelText(/nothing to open/)).toBeNull();
    expect(screen.getAllByLabelText('unread')).toHaveLength(1);
  });

  it('marks a note with nothing to open with an ⓘ', async () => {
    api([notification({ id: 9, kind: 'OFFER_NOTES', jobs: [], count: 0 })]);
    await renderApp(<AlertList />);
    expect(
      await screen.findByLabelText('Just for your information: nothing to open'),
    ).toBeOnTheScreen();
  });

  it('says when there is nothing yet, without marking anything read', async () => {
    const calls = api([]);
    await renderApp(<AlertList />);
    expect(await screen.findByText(/^Nothing yet\./)).toBeOnTheScreen();
    expect(calls.map((call) => call.operation)).not.toContain('MarkNotificationsRead');
  });

  it('shows why the list could not load', async () => {
    fakeApi({ Me: () => ({ data: { me: user } }) });
    await renderApp(<AlertList />);
    expect(await screen.findByRole('alert', {}, { timeout: 5000 })).toHaveTextContent(
      /No fake for Notifications/,
    );
  });
});

describe('BellButton', () => {
  it('shows the unread count and opens the list', async () => {
    api();
    await renderApp(<BellButton />);
    const bell = await screen.findByRole('button', { name: 'Notifications, 1 unread' });
    expect(screen.getByText('1')).toBeOnTheScreen();
    await fireEvent.press(bell);
    expect(router.push).toHaveBeenCalledWith('/alerts');
  });

  it('has no count when everything is read', async () => {
    api([]);
    await renderApp(<BellButton />);
    expect(await screen.findByRole('button', { name: 'Notifications' })).toBeOnTheScreen();
  });
});

describe('AlertList automation notes', () => {
  const moved = notification({
    id: 9,
    kind: 'NO_REPLY_AUTO',
    count: 1,
    jobs: [{ id: '5', title: 'Data Engineer', company: 'HelloFresh', fit: 0 }],
  });
  const drafts = notification({
    id: 8,
    kind: 'FOLLOW_UP_DRAFTS',
    searchName: 'ada@gmail.com',
    count: 2,
    jobs: [{ id: '6', title: 'BI Analyst', company: 'Zalando', fit: 0 }],
  });
  const offer = notification({
    id: 7,
    kind: 'OFFER_NOTES',
    count: 1,
    jobs: [{ id: '4', title: 'ML Engineer', company: 'N26', fit: 0 }],
  });
  const weekly = notification({
    id: 6,
    kind: 'WEEKLY_REPORT',
    jobs: [],
    weekly: {
      applied: 1,
      replies: 0,
      interviews: 0,
      newJobs: 3,
      goodJobs: 1,
      alerts: 0,
      tips: 2,
      best: null,
      pause: null,
    },
  });

  it('says what moved, where the drafts are and that offer notes are ready', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const calls = fakeApi({
      Me: () => ({ data: { me: user } }),
      Notifications: () => ({
        data: { notifications: { items: [moved, drafts, offer, weekly], unread: 4 } },
      }),
      MarkNotificationsRead: () => ({ data: { markNotificationsRead: 4 } }),
      UndoNoReply: () => ({ data: { undoNoReply: true } }),
    });
    await renderApp(<AlertList />);
    expect(await screen.findByText('1 job moved to No reply')).toBeOnTheScreen();
    expect(screen.getByText('Applied 30 days ago with no news')).toBeOnTheScreen();
    expect(screen.getByText('2 follow-up emails are ready in Gmail Drafts')).toBeOnTheScreen();
    expect(screen.getByText('Your offer notes for N26 are ready')).toBeOnTheScreen();
    expect(screen.getByText('Tap the job, then the Salary tab.')).toBeOnTheScreen();
    expect(screen.getByText('Search tuner: 2 tips on the Find tab')).toBeOnTheScreen();
    expect(screen.queryByText(/^Fit /)).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Open Gmail Drafts' }));
    expect(open).toHaveBeenCalledWith(draftsLink('ada@gmail.com'));
    expect(draftsLink('ada@gmail.com')).toBe(
      'https://mail.google.com/mail/u/ada%40gmail.com/#drafts',
    );

    await fireEvent.press(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByText('Undone')).toBeOnTheScreen();
    expect(calls).toContainEqual({ operation: 'UndoNoReply', variables: { notificationId: 9 } });
  });

  it('shows the error when Undo fails', async () => {
    fakeApi({
      Me: () => ({ data: { me: user } }),
      Notifications: () => ({ data: { notifications: { items: [moved], unread: 1 } } }),
      MarkNotificationsRead: () => ({ data: { markNotificationsRead: 1 } }),
      UndoNoReply: () => ({ errors: [{ message: 'Undo failed.' }] }),
    });
    await renderApp(<AlertList />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Undo' }));
    expect(await screen.findByText(/Undo failed/)).toBeOnTheScreen();
  });
});
