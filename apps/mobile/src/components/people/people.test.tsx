import type { JobContact, JobPeople } from '@jobsearch/data';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { Linking } from 'react-native';
import { fakeApi, job, user } from '../../test/fakeApi';
import { pickFromMenu } from '../../test/menu';
import { renderApp } from '../../test/render';
import { AccountPanel } from '../AccountPanel';
import { JobDetails } from '../JobDetails';
import { PeopleTab } from './PeopleTab';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), dismissAll: jest.fn() },
}));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(() => Promise.resolve(true)) }));

afterEach(() => {
  jest.restoreAllMocks();
  jest.mocked(router.push).mockClear();
  jest.mocked(Clipboard.setStringAsync).mockClear();
});

function contact(over: Partial<JobContact> & Pick<JobContact, 'id' | 'name'>): JobContact {
  return {
    title: 'Head of Data',
    email: 'anna@nordlicht.test',
    roleKind: 'HIRING_LEAD',
    state: 'NEW',
    roleRelevance: 'HIGH',
    evidenceConfidence: 'MEDIUM',
    freshness: 'FRESH',
    freshnessDays: 2,
    evidence: [
      {
        id: 1,
        source: 'TEAM_PAGE',
        url: 'https://nordlicht.test/team',
        quote: 'Anna Weber, Head of Data',
        quoteMatched: true,
        byAi: false,
        readAt: '2026-12-01T10:00:00.000Z',
      },
    ],
    emailChecks: [
      { state: 'PUBLISHED', url: 'https://nordlicht.test/team', checkedAt: '2026-12-01' },
    ],
    otherJobs: 0,
    possiblySame: 0,
    sameNameIds: [],
    keptUntil: '2027-03-01T10:00:00.000Z',
    sentAt: null,
    roleKindByUser: null,
    roleDetail: 'HEAD_OF_TEAM',
    teamMatch: 'UNKNOWN',
    reasons: [],
    recommended: false,
    threads: [],
    wroteRecently: null,
    ...over,
  };
}

const anna = contact({ id: 11, name: 'Anna Weber' });
const legal = contact({ id: 12, name: 'Max Muster', roleKind: 'LEGAL', roleRelevance: 'LOW' });

function people(over: Partial<JobPeople> = {}): JobPeople {
  return {
    jobId: '7',
    website: 'nordlicht.test',
    websiteIsYours: false,
    companyName: 'Acme GmbH',
    websiteFound: false,
    search: {
      status: 'DONE',
      error: null,
      finishedAt: '2026-12-01T10:00:00.000Z',
      pages: [
        { source: 'IMPRESSUM', url: 'https://nordlicht.test/impressum', found: 1, skipped: null },
        { source: 'TEAM_PAGE', url: 'https://nordlicht.test/team', found: 1, skipped: null },
      ],
    },
    contacts: [anna, legal],
    ...over,
  };
}

const disabled = { errors: [{ message: 'off', extensions: { apiCode: 'PEOPLE_DISABLED' } }] };

function api(tab: JobPeople | typeof disabled = people(), extra = {}) {
  return fakeApi({
    Me: () => ({ data: { me: user } }),
    PeopleEnabled: () => ({ data: { peopleEnabled: true } }),
    // Outreach off: these tests are the one-off draft. Answering it also stops a failed request
    // from being asked again after the test ended.
    OutreachEnabled: () => ({ data: { outreachEnabled: false } }),
    JobPeople: () => ('errors' in tab ? tab : { data: { jobPeople: tab } }),
    FindPeople: () => ({
      data: {
        findPeople: people({
          search: { status: 'QUEUED', error: null, finishedAt: null, pages: [] },
        }),
      },
    }),
    SetContactState: () => ({ data: { setContactState: true } }),
    DeleteContact: () => ({ data: { deleteContact: true } }),
    BlockContact: () => ({ data: { blockContact: true } }),
    OutreachDraft: (v) => ({
      data: {
        outreachDraft: {
          to: 'anna@nordlicht.test',
          subject: 'Data Engineer role',
          body:
            (v['input'] as { language?: string }).language === 'de' ? 'Hallo Anna' : 'Hello Anna',
          sourceLine: 'I found your details on the team page of Nordlicht GmbH.',
          language: (v['input'] as { language?: string }).language ?? 'en',
          facts: [],
          sentAt: null,
          emailBounced: false,
          aiLeftToday: 17,
          aiDailyLimit: 20,
        },
      },
    }),
    MarkOutreachSent: () => ({ data: { markOutreachSent: '2026-12-03T10:00:00.000Z' } }),
    ImproveOutreachDraft: () => ({
      errors: [{ message: 'no key', extensions: { apiCode: 'AI_KEY_MISSING' } }],
    }),
    ...extra,
  });
}

describe('People on the phone', () => {
  it('shows the groups, folds Legal, and keeps a person', async () => {
    const calls = api();
    await renderApp(<PeopleTab jobId="7" />);
    expect(await screen.findByText('Anna Weber')).toBeOnTheScreen();
    expect(screen.getByText('BEST TO CONTACT · 1')).toBeOnTheScreen();
    // Legal is folded: Max is not shown until it is opened.
    expect(screen.queryByText('Max Muster')).toBeNull();
    await fireEvent.press(screen.getByText(/LEGAL CONTACTS/));
    expect(screen.getByText('Max Muster')).toBeOnTheScreen();
    await fireEvent.press(screen.getAllByRole('button', { name: 'Keep' })[0]!);
    await waitFor(() => {
      expect(calls.find((c) => c.operation === 'SetContactState')?.variables).toEqual({
        input: { jobId: '7', contactId: 11, state: 'KEPT' },
      });
    });
    expect(
      screen.getByText('The app never sends anything. You decide who to contact, and how.'),
    ).toBeOnTheScreen();
  });

  it('opens a LinkedIn or Google search for the company outside the app', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    api();
    await renderApp(<PeopleTab jobId="7" />);
    expect(await screen.findByText('Not the right people?')).toBeOnTheScreen();
    // One short LinkedIn search per role.
    await fireEvent.press(screen.getByRole('button', { name: 'Hiring manager' }));
    expect(open.mock.calls[0]?.[0]).toBe(
      'https://www.linkedin.com/search/results/people/?keywords=Acme%20hiring%20manager',
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Search Google' }));
    expect(open.mock.calls[1]?.[0]).toMatch(
      /^https:\/\/www\.google\.com\/search\?q=site%3Alinkedin\.com%2Fin/,
    );
  });

  it('starts a search and says where it looked', async () => {
    const calls = api(people({ search: null, contacts: [] }));
    await renderApp(<PeopleTab jobId="7" />);
    expect(await screen.findByText('No people looked up for this job yet')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Find people' }));
    expect(await screen.findByText('Looking for people…')).toBeOnTheScreen();
    expect(calls.some((c) => c.operation === 'FindPeople')).toBe(true);
  });

  it('shows partial, failed and empty searches', async () => {
    const skipped = {
      source: 'TEAM_PAGE',
      url: 'https://nordlicht.test/team',
      found: 0,
      skipped: 'ROBOTS',
    };
    api(people({ search: { status: 'PARTIAL', error: null, finishedAt: null, pages: [skipped] } }));
    const first = await renderApp(<PeopleTab jobId="7" />);
    expect(
      await screen.findByText('Found what we could, but not every page could be read.'),
    ).toBeOnTheScreen();
    expect(
      screen.getByText('Team page · skipped: robots.txt asks apps not to read it'),
    ).toBeOnTheScreen();
    await first.unmount();
    jest.restoreAllMocks();

    api(
      people({
        search: { status: 'FAILED', error: 'x', finishedAt: null, pages: [] },
        contacts: [],
      }),
    );
    const second = await renderApp(<PeopleTab jobId="7" />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/The search did not finish/);
    await second.unmount();
    jest.restoreAllMocks();

    api(people({ contacts: [] }));
    await renderApp(<PeopleTab jobId="7" />);
    expect(await screen.findByText('No named people found')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: /Where we looked/ }));
    expect(screen.getByText('Impressum · 1 person')).toBeOnTheScreen();
  });

  it('says when People was switched off, and links to Account', async () => {
    api(disabled);
    await renderApp(<PeopleTab jobId="7" />);
    // The app asks once more after a failed request, then shows the answer.
    expect(await screen.findByRole('alert', {}, { timeout: 4000 })).toHaveTextContent(
      /People is not switched on for your account/,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Open People data' }));
    expect(router.push).toHaveBeenCalledWith('/account');
  });

  it('shows the proof and blocks a person after the tick', async () => {
    const openUrl = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const calls = api();
    await renderApp(<PeopleTab jobId="7" />);
    await fireEvent.press(await screen.findByText('Anna Weber'));
    expect(screen.getByText('“Anna Weber, Head of Data”')).toBeOnTheScreen();
    expect(screen.getByText('Exact quote found on the page')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('link', { name: 'Open the page' }));
    expect(openUrl).toHaveBeenCalledWith('https://nordlicht.test/team');
    await fireEvent.press(screen.getByRole('button', { name: 'Do not contact' }));
    expect(screen.getByText('Delete this person and never show them again?')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Yes' }));
    await waitFor(() => {
      expect(calls.find((c) => c.operation === 'BlockContact')?.variables).toEqual({
        contactId: 11,
      });
    });
  });

  it('cancels a delete with the X', async () => {
    const calls = api();
    await renderApp(<PeopleTab jobId="7" />);
    await fireEvent.press(await screen.findByText('Anna Weber'));
    await fireEvent.press(screen.getByRole('button', { name: 'Delete now' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('button', { name: 'Delete now' })).toBeOnTheScreen();
    expect(calls.some((c) => c.operation === 'DeleteContact')).toBe(false);
  });

  it('drafts, copies, opens the mail app and notes "I sent it"', async () => {
    const openUrl = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const calls = api(people({ contacts: [{ ...anna, state: 'KEPT' }] }));
    await renderApp(<PeopleTab jobId="7" />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Draft message' }));
    expect(await screen.findByDisplayValue('Hello Anna')).toBeOnTheScreen();
    expect(
      screen.getByText('I found your details on the team page of Nordlicht GmbH.'),
    ).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Copy' }));
    await waitFor(() => {
      expect(Clipboard.setStringAsync).toHaveBeenCalledWith(
        'Data Engineer role\n\nHello Anna\n\n--\nI found your details on the team page of Nordlicht GmbH.',
      );
    });
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Open in my mail app' }));
    expect(openUrl).toHaveBeenLastCalledWith(
      expect.stringMatching(
        /^mailto:anna@nordlicht\.test\?subject=Data%20Engineer%20role&body=Hello%20Anna/,
      ),
    );

    await fireEvent.press(screen.getByRole('button', { name: 'Deutsch' }));
    expect(await screen.findByDisplayValue('Hallo Anna')).toBeOnTheScreen();

    expect(screen.getByText('17 of 20 AI improvements left today')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Improve with my AI key' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/API key/);

    await fireEvent.press(screen.getByRole('button', { name: 'I sent it' }));
    expect(await screen.findByText(/You sent it on/)).toBeOnTheScreen();
    expect(calls.find((c) => c.operation === 'MarkOutreachSent')?.variables).toMatchObject({
      sent: true,
    });
    // Nothing is ever sent by the app: no send operation exists.
    expect(calls.map((c) => c.operation)).not.toContain('SendOutreach');
  });

  it('shows people on the People tab only when People is on', async () => {
    fakeApi({
      Me: () => ({ data: { me: user } }),
      Job: () => ({ data: { job: job({ id: '7', title: 'Data Engineer' }) } }),
      PeopleEnabled: () => ({ data: { peopleEnabled: true } }),
      OutreachEnabled: () => ({ data: { outreachEnabled: false } }),
      JobPeople: () => ({ data: { jobPeople: people() } }),
    });
    await renderApp(<JobDetails id="7" />);
    // The People choice waits for the job and then for the People switch: two requests one after
    // the other, which can take more than the default second on a busy CI runner with coverage on.
    await screen.findByText('4 of 5', undefined, { timeout: 4000 });
    await pickFromMenu('Job tabs', 'People');
    expect(await screen.findByText('Anna Weber')).toBeOnTheScreen();
    jest.restoreAllMocks();

    fakeApi({
      Me: () => ({ data: { me: user } }),
      Job: () => ({ data: { job: job({ id: '8', title: 'Analyst' }) } }),
      PeopleEnabled: () => ({ data: { peopleEnabled: false } }),
    });
    await renderApp(<JobDetails id="8" />);
    expect(await screen.findByRole('header', { name: 'Analyst' })).toBeOnTheScreen();
    // The tab stays for the message drafts, without the people search.
    await pickFromMenu('Job tabs', 'People');
    expect(await screen.findByText('Messages to copy')).toBeOnTheScreen();
    expect(screen.queryByText('Anna Weber')).toBeNull();
  });
});

describe('Account › People data', () => {
  function account(enabled: boolean, summary: object) {
    return fakeApi({
      Me: () => ({ data: { me: user } }),
      AmLastAdmin: () => ({ data: { amLastAdmin: false } }),
      PeopleEnabled: () => ({ data: { peopleEnabled: enabled } }),
      PeopleSummary: () => ({ data: { peopleSummary: summary } }),
      UnblockEmail: () => ({ data: { unblockEmail: 1 } }),
      ClearBlockedContacts: () => ({ data: { clearBlockedContacts: 2 } }),
      DeleteAllContacts: () => ({ data: { deleteAllContacts: 12 } }),
    });
  }

  it('stays when People is off but data is kept, and deletes all after the tick', async () => {
    const calls = account(false, { contacts: 12, jobs: 4, blocked: 2, hasData: true });
    await renderApp(<AccountPanel />);
    expect(await screen.findByText('People you keep')).toBeOnTheScreen();
    expect(screen.getByLabelText('12 people')).toBeOnTheScreen();
    expect(screen.getByText(/pseudonymous, not anonymous/)).toBeOnTheScreen();

    await fireEvent.changeText(screen.getByLabelText('Email to unblock'), 'anna@acme.de');
    await fireEvent.press(screen.getByRole('button', { name: 'Unblock this email' }));
    expect(await screen.findByText('Unblocked. They can be found again.')).toBeOnTheScreen();
    expect(calls.find((c) => c.operation === 'UnblockEmail')?.variables).toEqual({
      email: 'anna@acme.de',
    });

    await fireEvent.press(screen.getByRole('button', { name: 'Clear "do not contact" list' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Yes, delete' }));
    expect(await screen.findByText('Your "do not contact" list is empty.')).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Delete all people' }));
    expect(
      screen.getByText(
        'Delete all 12 people and their proof now? Your "do not contact" list stays.',
      ),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Yes, delete' }));
    await waitFor(() => {
      expect(calls.some((c) => c.operation === 'DeleteAllContacts')).toBe(true);
    });
  });

  it('is hidden when People is off and nothing is kept', async () => {
    account(false, { contacts: 0, jobs: 0, blocked: 0, hasData: false });
    await renderApp(<AccountPanel />);
    expect(await screen.findByText('Download my-data.json')).toBeOnTheScreen();
    await waitFor(() => {
      expect(screen.queryByText('People you keep')).toBeNull();
    });
  });
});

describe('Find automatically (Brave) on the phone', () => {
  const found = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
      name: i === 0 ? 'Lea Probe' : `Person ${String(i)}`,
      title: i === 0 ? 'Talent Acquisition Partner' : null,
      url: `https://www.linkedin.com/in/p${String(i)}`,
      roleKind: i === 0 ? 'RECRUITER' : 'OTHER',
    }));
  const keys = (kinds: string[]) => () => ({
    data: {
      myApiKeys: kinds.map((kind) => ({
        kind,
        last4: 'abcd',
        model: null,
        credits: null,
        updatedAt: '2026-12-01T10:00:00.000Z',
      })),
    },
  });
  const usage = () => ({ data: { linkedInSearchUsage: { left: 7, limit: 10 } } });

  it('Find with Hunter shows an error with the way to fix it', async () => {
    api(people(), {
      MyApiKeys: keys(['HUNTER']),
      LinkedInSearchUsage: usage,
      HunterSearchUsage: () => ({ data: { hunterSearchUsage: { left: 20, limit: 20 } } }),
      FindPeopleWithHunter: () => ({
        errors: [{ message: 'x', extensions: { apiCode: 'HUNTER_KEY_MISSING' } }],
      }),
    });
    await renderApp(<PeopleTab jobId="7" />);
    expect(await screen.findByText('Hunter today: 0 / 20')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Find with Hunter' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Add your Hunter key/);
  });

  it('Find with Hunter without a key opens the guide with the links', async () => {
    api(people(), { MyApiKeys: keys([]), LinkedInSearchUsage: usage });
    await renderApp(<PeopleTab jobId="7" />);
    expect(
      await screen.findByText('Add a Hunter key to find people with their work email.'),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Add Hunter key' }));
    expect(await screen.findByText('Get a Hunter key')).toBeOnTheScreen();
  });

  it('Find with Hunter asks Hunter now and says what it found', async () => {
    let calls = 0;
    api(people(), {
      MyApiKeys: keys(['HUNTER']),
      LinkedInSearchUsage: usage,
      HunterSearchUsage: () => ({ data: { hunterSearchUsage: { left: 18, limit: 20 } } }),
      FindPeopleWithHunter: () => {
        calls += 1;
        const page =
          calls === 1
            ? { source: 'HUNTER', url: 'https://hunter.io', found: 0, skipped: 'BAD_REQUEST' }
            : { source: 'HUNTER', url: 'https://hunter.io', found: 1, skipped: null };
        return {
          data: {
            findPeopleWithHunter: people({
              search: { status: 'DONE', error: null, finishedAt: null, pages: [page] },
            }),
          },
        };
      },
    });
    await renderApp(<PeopleTab jobId="7" />);
    expect(await screen.findByText('Hunter today: 2 / 20')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Find with Hunter' }));
    expect(await screen.findByText(/^Hunter: Hunter could not search/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Find with Hunter' }));
    expect(await screen.findByText('Hunter found 1 person: see the list above')).toBeOnTheScreen();
  });

  it('is greyed out without a Brave key, and says where to add one', async () => {
    api(people(), { MyApiKeys: keys([]), LinkedInSearchUsage: usage });
    await renderApp(<PeopleTab jobId="7" />);
    expect(await screen.findByText('Not the right people?')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Find automatically' })).toBeDisabled();
    expect(
      screen.getByText('Add a Brave key in Settings › API keys to search automatically.'),
    ).toBeOnTheScreen();
  });

  it('shows the people Brave found; ✓ adds one, ✕ hides one', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const calls = api(people(), {
      MyApiKeys: keys(['BRAVE']),
      LinkedInSearchUsage: usage,
      FindPeopleOnLinkedIn: () => ({
        data: { findPeopleOnLinkedIn: { people: found(7), left: 6, limit: 10 } },
      }),
      AddContact: () => ({ data: { addContact: { id: 99 } } }),
    });
    await renderApp(<PeopleTab jobId="7" />);
    const button = await screen.findByRole('button', { name: 'Find automatically' });
    await waitFor(() => {
      expect(button).toBeEnabled();
    });
    await fireEvent.press(button);
    expect(await screen.findByText('7 people found')).toBeOnTheScreen();
    // One role badge in the list, one LinkedIn search button above it.
    expect(screen.getAllByText('Recruiter')).toHaveLength(2);
    expect(screen.getByText(/Today: 4 \/ 10/)).toBeOnTheScreen();
    expect(screen.queryByText('Person 6')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Show all 7' }));
    expect(screen.getByText('Person 6')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('linkedin.com/in/p0'));
    expect(open).toHaveBeenCalledWith('https://www.linkedin.com/in/p0');

    await fireEvent.press(screen.getAllByRole('button', { name: 'Add as my contact' })[0]!);
    expect(await screen.findByText('6 people found')).toBeOnTheScreen();
    expect(calls.find((c) => c.operation === 'AddContact')?.variables).toEqual({
      input: {
        jobId: '7',
        name: 'Lea Probe',
        title: 'Talent Acquisition Partner',
        url: 'https://www.linkedin.com/in/p0',
        note: 'From a search result',
      },
    });
    await fireEvent.press(screen.getAllByRole('button', { name: 'Not this person' })[0]!);
    expect(await screen.findByText('5 people found')).toBeOnTheScreen();
  });

  it('says when nothing was found, and shows an error', async () => {
    let fail = false;
    api(people(), {
      MyApiKeys: keys(['BRAVE']),
      LinkedInSearchUsage: usage,
      FindPeopleOnLinkedIn: () =>
        fail
          ? { errors: [{ message: 'x', extensions: { apiCode: 'BRAVE_NO_CREDITS' } }] }
          : { data: { findPeopleOnLinkedIn: { people: [], left: 6, limit: 10 } } },
    });
    await renderApp(<PeopleTab jobId="7" />);
    const button = await screen.findByRole('button', { name: 'Find automatically' });
    await waitFor(() => {
      expect(button).toBeEnabled();
    });
    await fireEvent.press(button);
    expect(await screen.findByText('No people found')).toBeOnTheScreen();
    fail = true;
    await fireEvent.press(screen.getByRole('button', { name: 'Find automatically' }));
    expect(
      await screen.findByText('Your Brave plan has no searches left this month.'),
    ).toBeOnTheScreen();
  });
});
