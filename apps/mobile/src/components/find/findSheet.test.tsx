import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { fakeApi } from '../../test/fakeApi';
import { renderApp } from '../../test/render';
import { FindPill } from './FindPill';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn() } }));

afterEach(() => {
  jest.restoreAllMocks();
});

const RESULT = {
  pages: 1,
  fetched: 12,
  created: 5,
  updated: 0,
  totalAvailable: null,
  hasMore: false,
  creditsRemaining: null,
  creditsCharged: 0,
  jobsAlreadyPaid: 0,
  newSince: null,
  resumed: false,
  warnings: ['lever:n26: 404 Not Found'],
  merged: null,
  bySource: null,
};

const SAVED = {
  id: 4,
  name: 'Analyst Vienna',
  source: 'ARBEITSAGENTUR',
  extraSources: [],
  boards: ['lever:n26'],
  titles: ['Analyst'],
  skills: [],
  countryCodes: ['AT'],
  locations: ['Vienna'],
  languages: [],
  skipFluentGerman: false,
  remoteOnly: true,
  excludeTitles: [],
  employmentTypes: ['part-time'],
  minSalaryEur: null,
  maxAgeDays: 7,
  pageSize: 25,
  maxPages: 4,
  onlyNew: true,
};

function api(over: Parameters<typeof fakeApi>[0] = {}, runs = 1) {
  return fakeApi({
    MyApiKeys: () => ({
      data: { myApiKeys: [{ kind: 'JSEARCH', last4: 'a9F2', paused: false }] },
    }),
    MyPoolKey: () => ({
      data: { myPoolKey: { state: 'NONE', requestedAt: null, note: null, askAgainAt: null } },
    }),
    SyncRuns: () => ({ data: { syncRuns: Array.from({ length: runs }, (_, id) => ({ id })) } }),
    MyProfile: () => ({ data: { myProfile: null } }),
    SavedSearches: () => ({ data: { savedSearches: [SAVED] } }),
    SetApiKeyPaused: (v) => ({
      data: { setApiKeyPaused: { kind: v['kind'], paused: v['paused'] } },
    }),
    ...over,
  });
}

async function open() {
  await renderApp(<FindPill />);
  await fireEvent.press(screen.getByRole('search', { name: 'Find jobs' }));
}

/** The last "Find jobs": the one in More search options when that is open. */
const findButton = () => screen.getAllByRole('button', { name: 'Find jobs' }).at(-1)!;

async function advanced() {
  await fireEvent.press(screen.getByRole('button', { name: 'Advanced' }));
}

async function addChip(label: string, text: string) {
  await fireEvent.changeText(screen.getByLabelText(label), text);
  await fireEvent.press(screen.getByRole('button', { name: `Add to ${label}` }));
}

function lastSearch(calls: { operation: string; variables: Record<string, unknown> }[]) {
  return calls.filter((c) => c.operation === 'SyncJobs').at(-1)?.variables['input'];
}

describe('Find jobs on the phone', () => {
  it('searches every board you can use, with the country, city and job type', async () => {
    const calls = api({ SyncJobs: () => ({ data: { syncJobs: RESULT } }) });
    await open();
    const find = screen.getByRole('button', { name: 'Find jobs' });
    expect(find).toBeDisabled();
    await addChip('Job titles', 'Data Analyst');

    // A new search looks worldwide until you tick a country.
    await fireEvent.press(screen.getByRole('button', { name: 'Country: Worldwide' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Germany' }));
    expect(screen.getByRole('button', { name: 'Country: Germany' })).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText('City (one country only)'), 'Berlin');
    expect(screen.getByRole('button', { name: 'Country: Germany · Berlin' })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Austria' }));
    expect(screen.getByRole('button', { name: 'Country: 2 countries' })).toBeOnTheScreen();
    // Every country is listed under the common ones; typing narrows the list.
    expect(screen.getByText('All countries A to Z')).toBeOnTheScreen();
    expect(screen.getByRole('checkbox', { name: 'Bahrain' })).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText('Type to find a country'), 'fra');
    expect(screen.queryByRole('checkbox', { name: 'Bahrain' })).toBeNull();
    await fireEvent.press(screen.getByRole('checkbox', { name: 'France' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'France' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Austria' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Germany' }));
    expect(screen.getByRole('button', { name: 'Country: Worldwide' })).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText('Type to find a country'), '');
    // Worldwide clears every tick in one go.
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Bahrain' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Worldwide' }));
    expect(screen.getByRole('button', { name: 'Country: Worldwide' })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Germany' }));

    await fireEvent.press(screen.getByRole('button', { name: 'Job type: Any' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Remote' }));
    expect(screen.getByRole('button', { name: 'Job type: Remote' })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Full time' }));
    expect(screen.getByRole('button', { name: 'Job type: 2 types' })).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('radio', { name: '7 days' }));
    // Skills sit right under the job titles.
    await addChip('Skills', 'SQL');
    // Language, salary and words to leave out sit in More search options › Filters.
    await advanced();
    expect(screen.getByRole('tab', { name: 'Filters' })).toBeSelected();
    await fireEvent.press(screen.getByRole('button', { name: 'Language of the ad: Any language' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'English' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'German' }));
    expect(
      screen.getByRole('button', { name: 'Language of the ad: English, German' }),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('checkbox', { name: 'German' }));
    await fireEvent.changeText(screen.getByLabelText('Min. salary (€ a year)'), '50.000');
    await addChip('Leave out titles with', 'senior');
    // The Advanced button counts the filters that are on inside it.
    expect(screen.getByRole('button', { name: 'Advanced (3)' })).toBeOnTheScreen();
    await fireEvent.press(findButton());
    // The sheets close; the result floats over the list with a row per board.
    expect(await screen.findByText('5 new jobs')).toBeOnTheScreen();
    expect(screen.getByText('JSearch')).toBeOnTheScreen();
    expect(screen.getByText('+5')).toBeOnTheScreen();
    expect(screen.getByText('lever:n26: 404 Not Found')).toBeOnTheScreen();
    expect(lastSearch(calls)).toMatchObject({
      source: 'JSEARCH',
      extraSources: ['ARBEITSAGENTUR', 'ARBEITNOW'],
      titles: ['Data Analyst'],
      countryCodes: ['DE'],
      locations: ['Berlin'],
      remoteOnly: true,
      employmentTypes: ['full-time'],
      excludeTitles: ['senior'],
      languages: ['en'],
      maxAgeDays: 7,
    });
    // Skills always go: the no-key boards keep only the jobs that name one.
    expect(lastSearch(calls)).toMatchObject({ skills: ['SQL'] });

    // A tap beside it folds it into a pill by the search line; the pill opens it again.
    await fireEvent.press(screen.getByRole('button', { name: '5 new' }));
    expect(screen.queryByText('5 new jobs')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Open the search result: 5 new' }));
    expect(screen.getByText('5 new jobs')).toBeOnTheScreen();
    // ✕ clears it.
    await fireEvent.press(screen.getByRole('button', { name: 'Close this message' }));
    expect(screen.queryByText('5 new jobs')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Open the search result: 5 new' })).toBeNull();
  });

  it('gets more jobs from JobsPipe and says when no-key boards were left out', async () => {
    let n = 0;
    const calls = api({
      SyncJobs: () => {
        n += 1;
        return {
          data: {
            syncJobs:
              n === 1
                ? {
                    ...RESULT,
                    hasMore: true,
                    warnings: [
                      'Searching without a key only covers Germany and nearby countries.',
                      'The Jobs API only covers the US, Canada, the UK, Australia and Germany, so it was skipped.',
                      'JSearch looks in one country a search: the first one you picked, or Germany if you picked none.',
                      'Something else.',
                    ],
                    bySource: [
                      {
                        source: 'JSEARCH',
                        fetched: 10,
                        created: 5,
                        merged: 0,
                        skipped: null,
                        hasMore: true,
                      },
                    ],
                  }
                : { ...RESULT, fetched: 3, created: 2, warnings: [], resumed: true },
          },
        };
      },
    });
    await open();
    await addChip('Job titles', 'Data Analyst');
    await fireEvent.press(screen.getByRole('button', { name: 'Find jobs' }));
    expect(
      await screen.findByText('Searching without a key only covers Germany and nearby countries.'),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(
        'JSearch looks in one country a search: the first one you picked, or Germany if you picked none.',
      ),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(
        'The Jobs API only covers the US, Canada, the UK, Australia and Germany, so it was skipped.',
      ),
    ).toBeOnTheScreen();
    expect(screen.getByText('Something else.')).toBeOnTheScreen();
    expect(
      screen.getByText('Searching without a key only covers Germany and nearby countries.'),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Get more jobs' }));
    expect(await screen.findByText('7 new jobs')).toBeOnTheScreen();
    expect(lastSearch(calls)).toMatchObject({ source: 'JSEARCH', resume: true });
    expect(screen.queryByRole('button', { name: 'Get more jobs' })).not.toBeOnTheScreen();
  });

  it('says when no board covers the country, and Add key opens Extend job search', async () => {
    api({
      SyncJobs: () => ({
        errors: [
          {
            message: 'None of your job boards covers this country.',
            extensions: { apiCode: 'NO_BOARD_FOR_COUNTRY' },
          },
        ],
      }),
    });
    await open();
    await addChip('Job titles', 'Data Analyst');
    await fireEvent.press(screen.getByRole('button', { name: 'Find jobs' }));
    expect(
      await screen.findByText('None of your job boards covers this country.'),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Add key' }));
    await waitFor(() => {
      expect(screen.getByRole('tab', { name: 'More boards' })).toBeSelected();
    });
  });

  it('looks back a week on the first search and fills in your profile', async () => {
    const calls = api(
      {
        MyProfile: () => ({ data: { myProfile: { targetRoles: ['Tester'], skills: ['QA'] } } }),
        SyncJobs: () => ({ errors: [{ message: 'The boards are down.' }] }),
      },
      0,
    );
    await open();
    expect(await screen.findByText('Tester')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Find jobs' }));
    expect(await screen.findByText(/The boards are down/)).toBeOnTheScreen();
    expect(lastSearch(calls)).toMatchObject({ maxAgeDays: 7, titles: ['Tester'] });
  });

  it('loads a saved search, searches its companies and saves it again', async () => {
    const calls = api({
      SyncJobs: () => ({ data: { syncJobs: RESULT } }),
      UpdateSavedSearch: () => ({ data: { updateSavedSearch: SAVED } }),
    });
    await open();
    await fireEvent.press(await screen.findByRole('button', { name: 'Analyst Vienna' }));
    expect(screen.getByRole('button', { name: 'Country: Austria · Vienna' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Job type: 2 types' })).toBeOnTheScreen();

    await advanced();
    await fireEvent.press(screen.getByRole('tab', { name: 'Companies' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Europe' }));
    expect(screen.getAllByRole('button', { name: 'Search 1 company' }).at(-1)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('radio', { name: 'Germany' }));
    const first = screen.getAllByRole('checkbox')[0]!;
    await fireEvent.press(first);
    await addChip('Not on the list? Its career page link', 'greenhouse:zoo');
    await fireEvent.press(screen.getAllByRole('button', { name: 'Search 3 companies' }).at(-1)!);
    await waitFor(() => {
      expect(lastSearch(calls)).toMatchObject({
        extraSources: ['ARBEITSAGENTUR', 'COMPANY_BOARDS', 'ARBEITNOW'],
      });
    });
    // After the search the sheet closed: open it again to save.
    await fireEvent.press(screen.getByRole('search', { name: 'Find jobs' }));

    await fireEvent.press(screen.getByRole('button', { name: 'Save search' }));
    expect(screen.getByLabelText('Name of the saved search')).toHaveDisplayValue('Analyst Vienna');
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(/^Saved\./)).toBeOnTheScreen();
    expect(calls.find((c) => c.operation === 'UpdateSavedSearch')?.variables).toMatchObject({
      id: 4,
    });
  });

  it('saves a new search and shows why saving failed', async () => {
    api({ CreateSavedSearch: () => ({ errors: [{ message: 'Too many saved searches.' }] }) });
    await open();
    await addChip('Job titles', 'Zookeeper');
    await fireEvent.press(screen.getByRole('button', { name: 'Save search' }));
    expect(screen.getByLabelText('Name of the saved search')).toHaveDisplayValue('Zookeeper');
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(/Too many saved searches/)).toBeOnTheScreen();
  });

  it('adds a job from a link, and pauses a board with a key', async () => {
    const calls = api({
      ReadJobPage: () => ({ errors: [{ message: 'Could not read the page.' }] }),
    });
    await open();
    await advanced();
    await fireEvent.press(screen.getByRole('tab', { name: 'Add job' }));
    // Only the search line's Find jobs: Add job has none of its own.
    expect(screen.getAllByRole('button', { name: 'Find jobs' })).toHaveLength(1);
    await fireEvent.changeText(
      screen.getByLabelText('Link to the job ad'),
      'https://jobs.example.com/1',
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Add' }));
    await waitFor(() => {
      expect(calls).toContainEqual({
        operation: 'ReadJobPage',
        variables: { url: 'https://jobs.example.com/1' },
      });
    });

    await fireEvent.press(screen.getByRole('tab', { name: 'More boards' }));
    expect(screen.getByText(/Your search already works without keys/)).toBeOnTheScreen();
    const on = await screen.findByLabelText('Use JSearch in Find jobs');
    await fireEvent(on, 'valueChange', false);
    await waitFor(() => {
      expect(calls).toContainEqual({
        operation: 'SetApiKeyPaused',
        variables: { kind: 'JSEARCH', paused: true },
      });
    });
  });

  it('shows a lent JobsPipe key as always on', async () => {
    api({
      MyApiKeys: () => ({ data: { myApiKeys: [] } }),
      MyPoolKey: () => ({
        data: { myPoolKey: { state: 'APPROVED', requestedAt: null, note: null, askAgainAt: null } },
      }),
    });
    await open();
    await advanced();
    await fireEvent.press(screen.getByRole('tab', { name: 'More boards' }));
    expect(await screen.findByText(/Lent key from the Key pool/)).toBeOnTheScreen();
  });
});
