import type { AdminOverview, AppSettings, Invite } from '@jobsearch/data';
import { createQueryClient, DataProvider, makeStore } from '@jobsearch/data';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse } from 'msw';
import { Intl } from '@/test/intl';
import { ADMIN, api, server, session } from '@/test/server';
import { tipOf } from '../../test/tips';
import { AdminPage } from './AdminPage';

let settings: AppSettings;
let invites: Invite[];
const day = (back: number) => new Date(Date.now() - back * 86_400_000).toISOString();
const overview: AdminOverview = {
  users: 24,
  newThisWeek: 3,
  activeThisWeek: 11,
  withJobKey: 17,
  importsToday: 8,
  jobsAddedToday: 312,
  jobsRemovedLastNight: 41,
  week: [6, 5, 4, 3, 2, 1, 0].map((back, i) => ({
    day: day(back),
    imports: [4, 7, 3, 9, 12, 6, 8][i] ?? 0,
  })),
  health: [
    { service: 'DATABASE', state: 'OK', offInEnv: false, nextRunAt: null, memoryPercent: null },
    { service: 'REDIS', state: 'OK', offInEnv: false, nextRunAt: null, memoryPercent: 12 },
    { service: 'WORKERS', state: 'DOWN', offInEnv: false, nextRunAt: null, memoryPercent: null },
    { service: 'PDF_MAKER', state: 'OK', offInEnv: false, nextRunAt: null, memoryPercent: null },
    {
      service: 'RESUME_MATCHER',
      state: 'DOWN',
      offInEnv: false,
      nextRunAt: null,
      memoryPercent: null,
    },
    { service: 'GMAIL', state: 'OFF', offInEnv: true, nextRunAt: null, memoryPercent: null },
    { service: 'SCHEDULER', state: 'OK', offInEnv: false, nextRunAt: day(-1), memoryPercent: null },
    { service: 'STILL_OPEN', state: 'OFF', offInEnv: false, nextRunAt: null, memoryPercent: null },
  ],
};
const sent: { operation: string; input: unknown }[] = [];

beforeEach(() => {
  sent.length = 0;
  session.user = ADMIN;
  settings = {
    signupMode: 'OPEN',
    dailyCreditCap: 100,
    maxSavedSearches: 10,
    schedulerOn: true,
    stillOpenOn: true,
    aiScoreOn: true,
    schedulerOffInEnv: false,
    stillOpenOffInEnv: true,
    poolAutoApprove: true,
    poolKeyLimit: 500,
    poolWaitHours: 24,
    peopleRollout: 'ADMINS',
    outreachRollout: 'ADMINS',
    gmailSendRollout: 'OFF',
    aiRunningPerUser: 2,
    waitingJobsPerUser: 20,
    peopleLocked: true,
  };
  invites = [
    {
      id: 1,
      token: 'Mx91abcdef',
      createdAt: '2026-11-08T10:00:00.000Z',
      expiresAt: null,
      maxUses: 10,
      uses: 3,
      state: 'ACTIVE',
    },
  ];
  server.use(
    api.query('AdminUsers', () => HttpResponse.json({ data: { adminUsers: [] } })),
    api.query('AdminOverview', () => HttpResponse.json({ data: { adminOverview: overview } })),
    api.query('AppSettings', () => HttpResponse.json({ data: { appSettings: settings } })),
    api.mutation('UpdateAppSettings', ({ variables }) => {
      sent.push({ operation: 'UpdateAppSettings', input: variables['input'] });
      settings = { ...settings, ...(variables['input'] as Partial<AppSettings>) };
      return HttpResponse.json({ data: { updateAppSettings: settings } });
    }),
    api.query('Invites', () => HttpResponse.json({ data: { invites } })),
    api.query('AdminGmailSending', () =>
      HttpResponse.json({
        data: { adminGmailSending: { usersAllowed: 2, sentToday: 5, unknown: 1 } },
      }),
    ),
    api.mutation('CreateInvite', ({ variables }) => {
      sent.push({ operation: 'CreateInvite', input: variables['input'] });
      const made: Invite = {
        id: 2,
        token: 'k7Q2xyz',
        createdAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
        maxUses: 1,
        uses: 0,
        state: 'ACTIVE',
      };
      invites = [made, ...invites];
      return HttpResponse.json({ data: { createInvite: made } });
    }),
    api.mutation('CancelInvite', ({ variables }) => {
      sent.push({ operation: 'CancelInvite', input: variables['id'] });
      invites = invites.filter((i) => i.id !== variables['id']);
      return HttpResponse.json({ data: { cancelInvite: variables['id'] } });
    }),
  );
});

function renderPage() {
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({ queries: { retry: false }, mutations: { retry: false } });
  render(
    <Intl locale="en">
      <DataProvider store={makeStore()} queryClient={queryClient}>
        <AdminPage />
      </DataProvider>
    </Intl>,
  );
}

describe('Admin › Sign-up & access', () => {
  it('switches sign-up to invite only, and makes, copies and cancels invite links', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    renderPage();

    await user.click(await screen.findByRole('tab', { name: 'Sign-up & access' }));
    expect(await screen.findByRole('radio', { name: /Open to everyone/ })).toBeChecked();
    await user.click(screen.getByRole('radio', { name: /Invite only/ }));
    expect(await screen.findByText('Saved.')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Invite only/ })).toBeChecked();

    expect(await screen.findByText('3 of 10')).toBeInTheDocument();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Can be used' }), 'Once');
    await user.click(screen.getByRole('button', { name: '+ New invite link' }));
    const made = await screen.findByRole('button', { name: 'Copy link k7Q2…' });
    await user.click(made);
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/signup?invite=k7Q2xyz`);
    expect(made).toHaveTextContent('Copied');

    await user.click(screen.getByRole('button', { name: 'Cancel link Mx91…' }));
    expect(await screen.findByText('0 of 1')).toBeInTheDocument();
    expect(screen.queryByText('3 of 10')).toBeNull();
    expect(sent).toEqual([
      { operation: 'UpdateAppSettings', input: { signupMode: 'INVITE' } },
      { operation: 'CreateInvite', input: { expiresInDays: 7, maxUses: 1 } },
      { operation: 'CancelInvite', input: 1 },
    ]);
  });
});

describe('Admin › People', () => {
  it('switches the rollout and ticks accounts for the allowlist', async () => {
    let anna = {
      id: 5,
      name: 'Anna',
      email: 'anna@example.com',
      role: 'USER',
      joinedAt: day(30),
      lastSeenAt: day(1),
      disabled: false,
      hasJobKey: false,
      importsThisMonth: 0,
      peopleAllowed: false,
      peopleAllowedAt: null as string | null,
      peopleAllowedByName: null as string | null,
    };
    // The owner unlocked the later steps (PEOPLE_EVERYONE_UNLOCKED=true).
    settings = { ...settings, peopleLocked: false };
    server.use(
      api.query('AdminUsers', () => HttpResponse.json({ data: { adminUsers: [anna] } })),
      api.mutation('SetPeopleAllowed', ({ variables }) => {
        const input = variables['input'] as { userId: number; allowed: boolean };
        sent.push({ operation: 'SetPeopleAllowed', input });
        anna = {
          ...anna,
          peopleAllowed: input.allowed,
          peopleAllowedAt: '2026-12-07T10:00:00.000Z',
          peopleAllowedByName: 'Mohamed',
        };
        return HttpResponse.json({ data: { setPeopleAllowed: anna } });
      }),
    );
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('tab', { name: 'People' }));
    const people = within(
      await screen.findByRole('group', { name: 'Who can use People Intelligence?' }),
    );
    const outreach = within(
      screen.getByRole('group', { name: 'Outreach: saved messages and follow-ups' }),
    );
    expect(people.getByRole('radio', { name: /Admins only/ })).toBeChecked();
    // Outreach has its own switch (D1), also admins first.
    expect(outreach.getByRole('radio', { name: /Admins only/ })).toBeChecked();
    expect(screen.getByText(/Used only when "Admins and chosen accounts" is picked/)).toBeVisible();
    await user.click(people.getByRole('radio', { name: /Admins and chosen accounts/ }));
    expect(await screen.findByText('These ticked accounts can use People now.')).toBeVisible();

    // Typing a name that nobody has hides Anna; typing hers shows her again.
    const find = screen.getByPlaceholderText('Find by name or email');
    await user.type(find, 'zzz');
    expect(screen.queryByRole('button', { name: 'Allow People for Anna' })).toBeNull();
    await user.clear(find);
    await user.type(find, 'ann');
    await user.click(screen.getByRole('button', { name: 'Allow People for Anna' }));
    expect(await screen.findByText('Allowed')).toBeVisible();
    expect(screen.getByText(/^Added by Mohamed, .*2026$/)).toBeVisible();
    expect(screen.getByText('1 of 10 chosen')).toBeVisible();
    expect(screen.getByText(/You never see anyone's people or messages/)).toBeVisible();
    await user.click(outreach.getByRole('radio', { name: /Everyone/ }));
    await waitFor(() => {
      expect(sent).toHaveLength(3);
    });

    // Gmail sending: its own switch, Off at first, with counts only.
    const gmail = within(screen.getByRole('group', { name: 'Gmail sending' }));
    expect(gmail.getByRole('radio', { name: /Off/ })).toBeChecked();
    expect(screen.getByText('Accounts with sending allowed').nextSibling).toHaveTextContent('2');
    expect(screen.getByText('Emails sent today, all users').nextSibling).toHaveTextContent('5');
    expect(screen.getByText('Unknown, waiting for the user').nextSibling).toHaveTextContent('1');
    await user.click(gmail.getByRole('radio', { name: /Admins only/ }));
    await waitFor(() => {
      expect(sent).toEqual([
        { operation: 'UpdateAppSettings', input: { peopleRollout: 'ALLOWLIST' } },
        { operation: 'SetPeopleAllowed', input: { userId: 5, allowed: true } },
        { operation: 'UpdateAppSettings', input: { outreachRollout: 'EVERYONE' } },
        { operation: 'UpdateAppSettings', input: { gmailSendRollout: 'ADMINS' } },
      ]);
    });
  });
});

describe('Admin › People locks', () => {
  const person = (id: number, allowed: boolean) => ({
    id,
    name: `User ${id}`,
    email: `user${id}@example.com`,
    role: 'USER',
    joinedAt: day(30),
    lastSeenAt: day(1),
    disabled: false,
    hasJobKey: false,
    importsThisMonth: 0,
    peopleAllowed: allowed,
    peopleAllowedAt: allowed ? '2026-12-07T10:00:00.000Z' : null,
    peopleAllowedByName: null,
  });

  it('greys out locked steps and stops a full list', async () => {
    const accounts = [
      ...Array.from({ length: 10 }, (_, i) => person(i + 10, true)),
      person(30, false),
    ];
    server.use(
      api.query('AdminUsers', () => HttpResponse.json({ data: { adminUsers: accounts } })),
    );
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('tab', { name: 'People' }));
    const people = within(
      await screen.findByRole('group', { name: 'Who can use People Intelligence?' }),
    );
    const outreach = within(
      screen.getByRole('group', { name: 'Outreach: saved messages and follow-ups' }),
    );
    // People: Everyone is locked. Outreach: anything past admins is locked.
    expect(people.getByRole('radio', { name: /Everyone/ })).toBeDisabled();
    expect(people.getByRole('radio', { name: /Admins and chosen accounts/ })).toBeEnabled();
    expect(outreach.getByRole('radio', { name: /Admins and chosen accounts/ })).toBeDisabled();
    expect(outreach.getByRole('radio', { name: /Everyone/ })).toBeDisabled();
    const gmail = within(screen.getByRole('group', { name: 'Gmail sending' }));
    expect(gmail.getByRole('radio', { name: /Everyone/ })).toBeDisabled();
    expect(gmail.getByRole('radio', { name: /Admins and chosen accounts/ })).toBeEnabled();
    expect(tipOf(people.getByText(/Locked for now/).closest('label') as HTMLElement)).toContain(
      'PEOPLE_EVERYONE_UNLOCKED',
    );

    expect(await screen.findByText('10 of 10 chosen')).toBeVisible();
    expect(screen.getAllByText(/^Added .*2026$/)).toHaveLength(10);
    // The 11th account cannot be ticked; the tooltip says why.
    expect(
      screen.getByRole('button', { name: 'The list is full. Take someone off to add another.' }),
    ).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Take People away from User 10' })).toBeEnabled();
  });

  it('shows the server refusal for a full list', async () => {
    server.use(
      api.query('AdminUsers', () =>
        HttpResponse.json({ data: { adminUsers: [person(30, false)] } }),
      ),
      api.mutation('SetPeopleAllowed', () =>
        HttpResponse.json({
          data: null,
          errors: [
            {
              message: 'full',
              extensions: { apiCode: 'ALLOWLIST_FULL', apiParams: { max: 10 } },
            },
          ],
        }),
      ),
    );
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('tab', { name: 'People' }));
    await user.click(await screen.findByRole('button', { name: 'Allow People for User 30' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The list is full: at most 10 chosen accounts.',
    );
  });
});

describe('Admin › Overview', () => {
  it('opens first, with counts, server health with fix hints, and the week', async () => {
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByRole('tab', { name: 'Overview' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(await screen.findByText('17 of 24')).toBeInTheDocument();
    expect(screen.getByText('7 use free sources only')).toBeInTheDocument();
    expect(screen.getByText('312 jobs added, 41 removed last night')).toBeInTheDocument();

    const health = within(screen.getByRole('region', { name: 'Server health' }));
    const row = (name: string) => within(health.getByText(name).closest('li') as HTMLElement);
    expect(row('Resume-Matcher').getByText(/start it with pnpm rm:up/)).toBeInTheDocument();
    expect(row('Resume-Matcher').getByRole('img', { name: 'Problem' })).toBeInTheDocument();
    expect(row('Gmail').getByText(/add GOOGLE_CLIENT_ID/)).toBeInTheDocument();
    expect(row('Scheduled searches').getByText(/On · next run/)).toBeInTheDocument();
    expect(row('“Still open?” check').getByText('Off on the Limits tab')).toBeInTheDocument();
    expect(row('Redis').getByText('Running · 12% of its memory used')).toBeInTheDocument();
    expect(row('Background workers').getByText(/see the Queues tab/)).toBeInTheDocument();

    // The chart's numbers, for screen readers too.
    const week = within(screen.getByRole('region', { name: 'Last 7 days' }));
    expect(week.getAllByRole('row')).toHaveLength(7);

    await user.click(health.getByRole('button', { name: 'Check again' }));
    expect(await health.findByRole('button', { name: 'Check again' })).toBeEnabled();
  });
});

describe('Admin › Limits', () => {
  it('saves a number when you leave the box, and a switch at once', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('tab', { name: 'Limits' }));

    const cap = await screen.findByRole('spinbutton', { name: /most credits a day/ });
    await user.clear(cap);
    await user.type(cap, '40');
    await user.tab();
    expect(await screen.findByText('Saved.')).toBeInTheDocument();

    // A value out of range goes back to the saved one, without a save.
    const max = screen.getByRole('spinbutton', { name: 'Most saved searches per user' });
    await user.clear(max);
    await user.type(max, '0');
    await user.tab();
    expect(max).toHaveValue(10);

    const scheduler = screen.getByRole('switch', { name: 'Run scheduled searches' });
    expect(scheduler).toBeChecked();
    await user.click(scheduler);
    await vi.waitFor(() => {
      expect(scheduler).not.toBeChecked();
    });

    // .env keeps the nightly check off: the switch says so and can't be turned on here.
    const stillOpen = screen.getByRole('switch', { name: /still open/ });
    expect(stillOpen).not.toBeChecked();
    expect(stillOpen).toBeDisabled();
    expect(stillOpen).toHaveAccessibleDescription(/Switched off in the server’s .env file/);

    // Off hides the AI score tab for everyone.
    const aiScore = screen.getByRole('switch', { name: 'AI score tab' });
    expect(aiScore).toHaveAccessibleDescription(/hides the AI score tab/);
    await user.click(aiScore);
    await vi.waitFor(() => {
      expect(aiScore).not.toBeChecked();
    });

    expect(sent).toEqual([
      { operation: 'UpdateAppSettings', input: { dailyCreditCap: 40 } },
      { operation: 'UpdateAppSettings', input: { schedulerOn: false } },
      { operation: 'UpdateAppSettings', input: { aiScoreOn: false } },
    ]);
  });

  it('saves the AI jobs each user may have running and waiting', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('tab', { name: 'Limits' }));

    const running = await screen.findByRole('spinbutton', { name: /AI jobs running at once/ });
    expect(running).toHaveValue(2);
    await user.clear(running);
    await user.type(running, '3');
    await user.tab();
    const waiting = screen.getByRole('spinbutton', { name: /AI jobs waiting/ });
    expect(waiting).toHaveValue(20);
    await user.clear(waiting);
    await user.type(waiting, '40');
    await user.tab();
    // Out of range: back to the saved value, nothing sent.
    await user.clear(running);
    await user.type(running, '21');
    await user.tab();
    await vi.waitFor(() => {
      expect(sent).toEqual([
        { operation: 'UpdateAppSettings', input: { aiRunningPerUser: 3 } },
        { operation: 'UpdateAppSettings', input: { waitingJobsPerUser: 40 } },
      ]);
    });
  });

  it('moves between tabs with the arrow keys', async () => {
    const user = userEvent.setup();
    renderPage();
    const users = await screen.findByRole('tab', { name: 'Users' });
    await user.click(users);
    await user.keyboard('{ArrowLeft}');
    expect(screen.getByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{ArrowLeft}');
    expect(screen.getByRole('tab', { name: 'Phone app' })).toHaveAttribute('aria-selected', 'true');
    expect(
      await within(screen.getByRole('tabpanel')).findByText(/Paste the link after a new app build/),
    ).toBeInTheDocument();
    await user.keyboard('{ArrowLeft}');
    expect(screen.getByRole('tab', { name: 'Videos' })).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{ArrowLeft}');
    expect(screen.getByRole('tab', { name: 'Key pool' })).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{ArrowLeft}');
    expect(screen.getByRole('tab', { name: 'Queues' })).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{ArrowLeft}');
    expect(screen.getByRole('tab', { name: 'Limits' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Limits' })).toHaveFocus();
    expect(
      within(screen.getByRole('tabpanel')).getByText(/Changes save on their own/),
    ).toBeInTheDocument();
  });
});

describe('Admin › Overview › Redis', () => {
  const redisRow = async (memoryPercent: number | null, state: 'OK' | 'DOWN' = 'OK') => {
    const at = overview.health.findIndex((c) => c.service === 'REDIS');
    overview.health[at] = {
      service: 'REDIS',
      state,
      offInEnv: false,
      nextRunAt: null,
      memoryPercent,
    };
    renderPage();
    const health = within(await screen.findByRole('region', { name: 'Server health' }));
    return within((await health.findByText('Redis')).closest('li') as HTMLElement);
  };

  it('warns when its memory is nearly full', async () => {
    const row = await redisRow(85);
    expect(row.getByText(/85% of its memory used, nearly full/)).toBeInTheDocument();
  });

  it('says Running when it has no memory limit', async () => {
    const row = await redisRow(null);
    expect(row.getByText('Running')).toBeInTheDocument();
  });

  it('says what still works when it is down', async () => {
    const row = await redisRow(null, 'DOWN');
    expect(row.getByText(/Logins still work; reading job pages is paused/)).toBeInTheDocument();
    expect(row.getByRole('img', { name: 'Problem' })).toBeInTheDocument();
  });
});
