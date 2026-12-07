import type {
  JobContact,
  JobPeople,
  OutreachMessage,
  OutreachSendAttempt,
  OutreachThread,
} from '@jobsearch/data';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import * as Clipboard from 'expo-clipboard';
import { fakeApi, user } from '../../test/fakeApi';
import { renderApp } from '../../test/render';
import { PeopleTab } from './PeopleTab';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), dismissAll: jest.fn() },
}));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(() => Promise.resolve(true)) }));

const NOW = '2026-12-01T10:00:00.000Z';

afterEach(() => {
  jest.restoreAllMocks();
  jest.mocked(Clipboard.setStringAsync).mockClear();
});

function contact(over: Partial<JobContact> = {}): JobContact {
  return {
    id: 11,
    name: 'Anna Weber',
    title: 'Head of Data',
    email: 'anna@nordlicht.test',
    roleKind: 'HIRING_LEAD',
    state: 'KEPT',
    roleRelevance: 'HIGH',
    evidenceConfidence: 'MEDIUM',
    freshness: 'FRESH',
    freshnessDays: 2,
    evidence: [],
    emailChecks: [],
    otherJobs: 0,
    possiblySame: 0,
    sameNameIds: [],
    keptUntil: null,
    sentAt: null,
    roleKindByUser: null,
    roleDetail: 'HEAD_OF_TEAM',
    teamMatch: 'SAME',
    reasons: [{ code: 'AD_HIRING_MANAGER', evidenceId: 1, team: null, days: null }],
    recommended: true,
    threads: [],
    wroteRecently: null,
    ...over,
  };
}

function message(over: Partial<OutreachMessage> = {}): OutreachMessage {
  return {
    id: 100,
    step: 0,
    revision: 1,
    subject: 'Data Engineer at Nordlicht',
    body: 'Hello Anna Weber,',
    sourceLine: 'Where I found your details: the team page of Nordlicht.',
    origin: 'TEMPLATE',
    removed: [],
    createdAt: NOW,
    sentAt: null,
    ...over,
  };
}

function thread(over: Partial<OutreachThread> = {}): OutreachThread {
  return {
    id: 7,
    contactId: 11,
    jobId: '7',
    purpose: 'HIRING_MANAGER_INTRO',
    channel: 'EMAIL',
    status: 'DRAFTED',
    language: 'en',
    relationNote: null,
    followUpAt: null,
    followUpCount: 0,
    sentAt: null,
    repliedAt: null,
    createdAt: NOW,
    steps: [{ step: 0, revisions: 1, latest: message() }],
    events: [{ id: 1, type: 'CREATED', at: NOW, status: 'DRAFTED' }],
    allowedStatuses: ['READY', 'SENT', 'CANCELLED'],
    allowedActions: ['EDIT', 'REGENERATE'],
    replyHint: null,
    noResponseHint: false,
    ...over,
  };
}

function tab(contacts: JobContact[]): JobPeople {
  return {
    jobId: '7',
    website: 'nordlicht.test',
    websiteIsYours: false,
    companyName: 'Acme GmbH',
    websiteFound: false,
    search: { status: 'DONE', error: null, finishedAt: NOW, pages: [] },
    contacts,
  };
}

/** The fake API with Outreach on. The thread changes as the phone records what you did. */
function api(
  people: JobPeople,
  current: OutreachThread = thread(),
  extra: Parameters<typeof fakeApi>[0] = {},
) {
  let shown = current;
  return fakeApi({
    ...extra,
    Me: () => ({ data: { me: user } }),
    PeopleEnabled: () => ({ data: { peopleEnabled: true } }),
    OutreachEnabled: () => ({ data: { outreachEnabled: true } }),
    JobPeople: () => ({ data: { jobPeople: people } }),
    OutreachThread: () => ({ data: { outreachThread: shown } }),
    StartOutreach: () => ({ data: { startOutreach: { existing: true, thread: shown } } }),
    SaveOutreachRevision: (v) => {
      const input = v['input'] as { subject: string; body: string };
      const saved = message({ id: 101, revision: 2, origin: 'USER', ...input });
      shown = { ...shown, steps: [{ step: 0, revisions: 2, latest: saved }] };
      return { data: { saveOutreachRevision: saved } };
    },
    SetOutreachStatus: (v) => {
      const input = v['input'] as { status: OutreachThread['status'] };
      shown = {
        ...shown,
        status: input.status,
        followUpAt: input.status === 'SENT' ? '2026-12-08T12:00:00.000Z' : null,
        allowedStatuses: ['FOLLOW_UP_SENT', 'REPLIED', 'NO_RESPONSE', 'CANCELLED'],
        allowedActions: ['SET_FOLLOW_UP', 'START_FOLLOW_UP', 'UNDO'],
        events: [{ id: 2, type: 'SENT', at: NOW, status: 'SENT' }, ...shown.events],
      };
      return { data: { setOutreachStatus: shown } };
    },
    SetOutreachFollowUp: () => ({ data: { setOutreachFollowUp: shown } }),
    SetContactRole: () => ({ data: { setContactRole: { id: 11 } } }),
  });
}

const sent = (calls: { operation: string; variables: object }[], operation: string) =>
  calls.filter((c) => c.operation === operation).map((c) => c.variables);

describe('People › Outreach on the phone', () => {
  it('shows the reason and status chips, and corrects the role in a sheet', async () => {
    const calls = api(
      tab([
        contact({
          reasons: [
            { code: 'AD_HIRING_MANAGER', evidenceId: 1, team: null, days: null },
            { code: 'OLD_EVIDENCE', evidenceId: null, team: null, days: 140 },
          ],
          threads: [
            {
              id: 7,
              purpose: 'HIRING_MANAGER_INTRO',
              channel: 'EMAIL',
              status: 'FOLLOW_UP_DUE',
              followUpAt: NOW,
              sentAt: null,
            },
          ],
        }),
      ]),
    );
    await renderApp(<PeopleTab jobId="7" />);
    expect(await screen.findByText('★ Anna Weber')).toBeOnTheScreen();
    expect(
      screen.getByText('The job ad names them as the manager for this role.'),
    ).toBeOnTheScreen();
    expect(screen.getByText(/The newest proof is 140 days old/)).toBeOnTheScreen();
    expect(screen.getByText('🔔 Follow-up due: your message to Anna Weber')).toBeOnTheScreen();
    expect(
      screen.getByRole('button', { name: 'Hiring manager intro · Follow-up due' }),
    ).toBeOnTheScreen();

    await fireEvent.press(screen.getByText('★ Anna Weber'));
    await fireEvent.press(screen.getByRole('button', { name: 'Role ▾' }));
    await fireEvent.press(screen.getByRole('radio', { name: /Recruiter/ }));
    await waitFor(() => {
      expect(sent(calls, 'SetContactRole')[0]).toEqual({
        input: { contactId: 11, roleKind: 'RECRUITER', jobId: '7' },
      });
    });
  });

  it('starts a message in a sheet, saves your text, notes "I sent it" and sets a reminder', async () => {
    const calls = api(tab([contact({ email: null })]));
    await renderApp(<PeopleTab jobId="7" />);
    await fireEvent.press(await screen.findByRole('button', { name: '✎ Write a message' }));
    expect(screen.getByText('New message to Anna Weber')).toBeOnTheScreen();
    // No published address: email cannot be picked.
    expect(screen.getByRole('radio', { name: 'Email' })).toBeDisabled();
    await fireEvent.press(screen.getByRole('radio', { name: 'Referral request' }));
    expect(screen.getByRole('button', { name: 'Start' })).toBeDisabled();
    await fireEvent.changeText(
      screen.getByLabelText('How do you know Anna Weber?'),
      'We studied together.',
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Start' }));
    expect(sent(calls, 'StartOutreach')[0]).toEqual({
      input: {
        jobId: '7',
        contactId: 11,
        purpose: 'REFERRAL_REQUEST',
        channel: 'LINKEDIN',
        relationNote: 'We studied together.',
      },
    });

    expect(await screen.findByText('Message to Anna Weber')).toBeOnTheScreen();
    expect(screen.getByText(/You already had this message/)).toBeOnTheScreen();
    expect(
      screen.getByText('Where I found your details: the team page of Nordlicht.'),
    ).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText('Message'), 'Hello Anna, mine.');
    await fireEvent.press(screen.getByRole('button', { name: '💾 Save' }));
    expect(await screen.findByText('✓ Saved as a new version')).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: '⧉ Copy' }));
    await waitFor(() => {
      expect(Clipboard.setStringAsync).toHaveBeenCalledWith(
        'Data Engineer at Nordlicht\n\nHello Anna, mine.\n\n--\nWhere I found your details: the team page of Nordlicht.',
      );
    });

    await fireEvent.press(screen.getByRole('button', { name: '✓ I sent it' }));
    expect(
      await screen.findByRole('button', { name: '✎ Write follow-up 1 of 2' }),
    ).toBeOnTheScreen();
    expect(sent(calls, 'SetOutreachStatus')[0]).toEqual({
      input: { status: 'SENT', threadId: 7 },
    });
    expect(screen.getByText('You sent it')).toBeOnTheScreen();

    jest.useFakeTimers({ now: new Date('2026-12-06T08:00:00.000Z'), doNotFake: ['setTimeout'] });
    await fireEvent.press(screen.getByRole('button', { name: '1 week' }));
    jest.useRealTimers();
    await waitFor(() => {
      expect(sent(calls, 'SetOutreachFollowUp')[0]).toEqual({
        input: { followUpAt: '2026-12-13T12:00:00.000Z', threadId: 7 },
      });
    });
  });

  it('offers the reply hint with a tick and an X', async () => {
    const due = thread({
      status: 'FOLLOW_UP_DUE',
      sentAt: NOW,
      allowedStatuses: ['FOLLOW_UP_SENT', 'REPLIED', 'NO_RESPONSE', 'CANCELLED'],
      allowedActions: ['SET_FOLLOW_UP', 'START_FOLLOW_UP'],
      replyHint: { receivedAt: '2026-12-05T09:00:00.000Z', subject: 'Re: Data Engineer' },
    });
    const calls = api(
      tab([
        contact({
          threads: [
            {
              id: 7,
              purpose: 'HIRING_MANAGER_INTRO',
              channel: 'EMAIL',
              status: 'FOLLOW_UP_DUE',
              followUpAt: NOW,
              sentAt: null,
            },
          ],
        }),
      ]),
      due,
    );
    await renderApp(<PeopleTab jobId="7" />);
    await fireEvent.press(await screen.findByText('🔔 Follow-up due: your message to Anna Weber'));
    expect(await screen.findByText(/Looks like Anna Weber replied/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Yes, mark as replied' }));
    await waitFor(() => {
      expect(sent(calls, 'SetOutreachStatus')[0]).toEqual({
        input: { status: 'REPLIED', at: '2026-12-05T09:00:00.000Z', threadId: 7 },
      });
    });
  });
  it('warns softly before writing again soon about another job', async () => {
    const sixDaysAgo = new Date(Date.now() - 6 * 86_400_000).toISOString();
    api(tab([contact({ wroteRecently: { jobId: '8', jobTitle: 'Analyst', sentAt: sixDaysAgo } })]));
    await renderApp(<PeopleTab jobId="7" />);
    await fireEvent.press(await screen.findByRole('button', { name: '✎ Write a message' }));
    expect(
      screen.getByText(
        'You wrote to Anna Weber about another job 6 days ago (Analyst). Writing again so soon can feel pushy.',
      ),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Start' })).toBeDisabled();
    await fireEvent.press(screen.getByRole('button', { name: 'Write anyway' }));
    expect(screen.getByRole('button', { name: 'Start' })).toBeEnabled();
  });

  it('sends with Gmail after you tick "I checked", and asks about an unknown result', async () => {
    const attempt = (over: Partial<OutreachSendAttempt>): OutreachSendAttempt => ({
      id: 1,
      threadId: 7,
      messageId: 90,
      accountId: 1,
      toAddress: 'anna@nordlicht.test',
      status: 'SENT',
      errorCode: null,
      tries: 1,
      approvedAt: NOW,
      sentAt: NOW,
      ...over,
    });
    let attempts = [
      attempt({ id: 2, messageId: 91, status: 'UNKNOWN', sentAt: null }),
      attempt({ id: 3, messageId: 92, status: 'FAILED', errorCode: 'GMAIL_REFUSED', sentAt: null }),
      attempt({ id: 4, messageId: 93 }),
    ];
    const calls = api(
      tab([
        contact({
          threads: [
            {
              id: 7,
              purpose: 'HIRING_MANAGER_INTRO',
              channel: 'EMAIL',
              status: 'DRAFTED',
              followUpAt: null,
              sentAt: null,
            },
          ],
        }),
      ]),
      thread(),
      {
        GmailSending: () => ({
          data: { gmailSending: { enabled: true, leftToday: 17, dailyLimit: 20 } },
        }),
        GmailStatus: () => ({
          data: {
            gmailStatus: {
              configured: true,
              accounts: [
                {
                  id: 1,
                  email: 'me@gmail.com',
                  connectedAt: NOW,
                  lastSyncAt: null,
                  lastError: null,
                  sendGrantedAt: NOW,
                },
              ],
            },
          },
        }),
        OutreachSendAttempts: () => ({ data: { outreachSendAttempts: attempts } }),
        ApproveOutreachSend: () => {
          const queued = attempt({ id: 9, messageId: 100, status: 'QUEUED', sentAt: null });
          attempts = [queued, ...attempts];
          return { data: { approveOutreachSend: queued } };
        },
        ResolveOutreachSend: () => {
          attempts = attempts.map((a) => (a.status === 'UNKNOWN' ? { ...a, status: 'SENT' } : a));
          return { data: { resolveOutreachSend: attempts[0] } };
        },
      },
    );
    await renderApp(<PeopleTab jobId="7" />);
    await fireEvent.press(
      await screen.findByRole('button', { name: 'Hiring manager intro · Drafted' }),
    );
    await fireEvent.press(await screen.findByRole('button', { name: '✓ Send with Gmail' }));
    expect(screen.getByText('Today: 3 / 20')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
    expect(screen.getByText('Tick "I checked this message" first')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('checkbox'));
    await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => {
      expect(sent(calls, 'ApproveOutreachSend')[0]).toEqual({
        input: { messageId: 100, accountId: 1 },
      });
    });
    expect(await screen.findByText('Queued')).toBeOnTheScreen();
    expect(screen.getByText('Gmail refused this mail, so nothing was sent.')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: '✓ Send with Gmail' })).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'It was sent' }));
    await waitFor(() => {
      expect(sent(calls, 'ResolveOutreachSend')[0]).toEqual({
        input: { attemptId: 2, action: 'WAS_SENT' },
      });
    });
  });

  it('says where to allow sending when no address may send, and Cancel closes the box', async () => {
    api(
      tab([
        contact({
          threads: [
            {
              id: 7,
              purpose: 'HIRING_MANAGER_INTRO',
              channel: 'EMAIL',
              status: 'DRAFTED',
              followUpAt: null,
              sentAt: null,
            },
          ],
        }),
      ]),
      thread(),
      {
        GmailSending: () => ({
          data: { gmailSending: { enabled: true, leftToday: 0, dailyLimit: 20 } },
        }),
        GmailStatus: () => ({ data: { gmailStatus: { configured: true, accounts: [] } } }),
        OutreachSendAttempts: () => ({ data: { outreachSendAttempts: [] } }),
      },
    );
    await renderApp(<PeopleTab jobId="7" />);
    await fireEvent.press(
      await screen.findByRole('button', { name: 'Hiring manager intro · Drafted' }),
    );
    await fireEvent.press(await screen.findByRole('button', { name: '✓ Send with Gmail' }));
    expect(await screen.findByText(/Allow sending on the website/)).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Send' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('button', { name: '✓ Send with Gmail' })).toBeOnTheScreen();
  });
});
