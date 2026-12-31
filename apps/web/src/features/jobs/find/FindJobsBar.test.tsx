import { createQueryClient, DataProvider, makeStore } from '@jobsearch/data';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse } from 'msw';
import { Intl } from '@/test/intl';
import { editSavedSearch } from '../../../components/quickPanelEvents';
import { SAVED } from '../../add-jobs/test/server';
import {
  api,
  boardKeys,
  PROFILE,
  requests,
  savedSearches,
  server,
  syncRunCount,
} from '../test/server';
import { FindJobsBar } from './FindJobsBar';

let store = makeStore();

function renderBar(locale: 'en' | 'de' = 'en') {
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({ queries: { retry: false } });
  store = makeStore();
  render(
    <Intl locale={locale}>
      <DataProvider store={store} queryClient={queryClient}>
        <FindJobsBar />
      </DataProvider>
    </Intl>,
  );
}

/** Find jobs inside the More search options panel. */
const panelFind = () =>
  within(screen.getByRole('dialog')).getByRole('button', { name: 'Find jobs' });

/** The input the last Find jobs sent to the API. */
function lastSearch(): Record<string, unknown> {
  const sync = requests.filter((r) => r.operation === 'SyncJobs').at(-1);
  return (sync?.variables['input'] ?? {}) as Record<string, unknown>;
}

async function typeTitle(user: ReturnType<typeof userEvent.setup>, title: string) {
  const box = await screen.findByRole('textbox', { name: 'Job title' });
  await user.type(box, `${title}{Enter}`);
}

afterEach(() => {
  boardKeys.length = 0;
  savedSearches.length = 0;
  syncRunCount.current = 1;
  window.history.replaceState(null, '', '/');
});

describe('Find jobs on My Jobs', () => {
  it('searches every board that needs no key, and says what it found', async () => {
    const user = userEvent.setup();
    renderBar();
    await typeTitle(user, 'Frontend developer');
    // Skills sit in the search line, right after the job title.
    await user.type(screen.getByRole('textbox', { name: 'Skills' }), 'React{Enter}');
    await user.click(screen.getByRole('button', { name: 'Advanced' }));
    await user.click(panelFind());

    // The result floats in the corner: a row per board with its new jobs.
    const result = await screen.findByRole('status');
    expect(result).toHaveTextContent('9 new jobs');
    expect(result).toHaveTextContent('Arbeitsagentur+9');
    expect(lastSearch()).toMatchObject({
      source: 'ARBEITSAGENTUR',
      extraSources: ['ARBEITNOW'],
      titles: ['Frontend developer'],
      maxAgeDays: 3,
      pageSize: 25,
      maxPages: 4,
      onlyNew: true,
    });
    // No country picked and no JobsPipe: no country is sent.
    expect(lastSearch()).not.toHaveProperty('countryCodes');
    expect(screen.getByText(/Stripe/)).toBeVisible();
    // The table follows the search's Posted days.
    expect(store.getState().jobsTable.postedWithinDays).toBe(3);

    // ✕ closes the result; the next search shows its own again.
    await user.click(screen.getByRole('button', { name: 'Close this message' }));
    expect(screen.queryByText('9 new jobs')).not.toBeInTheDocument();
    await user.click(panelFind());
    expect(await screen.findByText('9 new jobs')).toBeVisible();

    // A click outside folds it into a small pill; the pill opens it again.
    await user.click(document.body);
    expect(screen.queryByText('9 new jobs')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Open the search result: 9 new' }));
    expect(screen.getByText('9 new jobs')).toBeVisible();
  });

  it('keeps the skills box one line high: extra chips fold into +N', async () => {
    const user = userEvent.setup();
    renderBar();
    await typeTitle(user, 'Developer');
    await user.type(screen.getByRole('textbox', { name: 'Skills' }), 'react,vue,angular,ember,');
    expect(screen.queryByText('angular')).not.toBeInTheDocument();
    const more = screen.getByRole('button', { name: '2 more: show all' });
    await user.click(more);
    const all = screen.getByRole('group', { name: 'Skills' });
    expect(within(all).getByText('angular')).toBeVisible();
    await user.click(within(all).getByRole('button', { name: 'Remove ember' }));
    expect(within(all).queryByText('ember')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '1 more: show all' })).toHaveTextContent('+1');
    // A click outside closes the list.
    await user.click(screen.getByRole('textbox', { name: 'Job title' }));
    expect(screen.queryByRole('group', { name: 'Skills' })).not.toBeInTheDocument();
  });

  it('looks for ads in the languages you pick, and the table follows', async () => {
    const user = userEvent.setup();
    renderBar();
    await typeTitle(user, 'Developer');
    await user.click(screen.getByRole('button', { name: 'Advanced' }));
    const language = await screen.findByRole('button', {
      name: 'Language of the ad: Any language',
    });
    await user.click(language);
    // Your profile's languages (German A2) come first, then the others.
    expect(await screen.findByText('Your languages')).toBeVisible();
    expect(screen.getByText('Other languages')).toBeVisible();
    await user.click(screen.getByRole('checkbox', { name: 'German' }));
    await user.type(screen.getByRole('searchbox', { name: 'Type a language' }), 'eng');
    expect(screen.queryByRole('checkbox', { name: 'French' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: 'English' }));
    // The Advanced button says a filter is on, without opening the panel.
    expect(screen.getByLabelText('1 filter on')).toHaveTextContent('1');

    await user.click(panelFind());
    await waitFor(() => {
      expect(lastSearch()).toMatchObject({ languages: ['de', 'en'] });
    });
    expect(store.getState().jobsTable.filters.languages).toEqual(['de', 'en']);

    // Any language clears them, and the table shows every language again.
    await user.click(screen.getByRole('button', { name: 'Language of the ad: German, English' }));
    await user.click(screen.getByRole('checkbox', { name: 'Any language' }));
    await user.click(panelFind());
    await waitFor(() => {
      expect(lastSearch()).not.toHaveProperty('languages');
    });
    expect(store.getState().jobsTable.filters.languages).toBeUndefined();
  });

  it('asks for a job title first, and looks back a week on your very first search', async () => {
    syncRunCount.current = 0;
    const user = userEvent.setup();
    renderBar();
    await screen.findByRole('textbox', { name: 'Job title' });
    await user.click(screen.getByRole('button', { name: 'Find jobs' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Type at least one job title.');
    expect(requests.some((r) => r.operation === 'SyncJobs')).toBe(false);

    await typeTitle(user, 'Designer');
    await user.click(screen.getByRole('button', { name: 'Find jobs' }));
    await waitFor(() => {
      expect(lastSearch()).toMatchObject({ maxAgeDays: 7 });
    });
  });

  it('fills the job titles from My profile, never its skills, and shows a failed search', async () => {
    server.use(
      api.query('MyProfile', () =>
        HttpResponse.json({
          data: { myProfile: { ...PROFILE, targetRoles: ['QA engineer'], skills: ['Cypress'] } },
        }),
      ),
      api.mutation('SyncJobs', () =>
        HttpResponse.json({ errors: [{ message: 'The job boards are down' }] }),
      ),
    );
    const user = userEvent.setup();
    renderBar();
    expect(await screen.findByText('QA engineer')).toBeVisible();
    // Profile skills tune the resume; the Skills box only holds what you type.
    expect(screen.queryByText('Cypress')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Find jobs' }));
    expect(await screen.findByText(/The search failed/)).toBeVisible();
  });

  it('has Posted on the search line and keeps it when the filters are reset', async () => {
    const user = userEvent.setup();
    renderBar();
    await typeTitle(user, 'Tester');
    // Posted is on the line itself, not under Advanced.
    await user.selectOptions(screen.getByRole('combobox', { name: 'Posted' }), '30');
    await user.click(screen.getByRole('button', { name: 'Advanced' }));
    await user.click(screen.getByRole('button', { name: 'Reset the filters' }));
    expect(screen.getByRole('combobox', { name: 'Posted' })).toHaveValue('30');
    await user.click(panelFind());
    await waitFor(() => {
      expect(lastSearch()).toMatchObject({ maxAgeDays: 30 });
    });
  });

  it('gets more jobs from the board that had more, and says when no-key boards were left out', async () => {
    const result = (over: Record<string, unknown>) => ({
      pages: 4,
      fetched: 100,
      created: 60,
      updated: 0,
      totalAvailable: null,
      hasMore: true,
      creditsRemaining: null,
      creditsCharged: 0,
      jobsAlreadyPaid: 0,
      newSince: null,
      resumed: false,
      merged: 0,
      warnings: [],
      bySource: null,
      ...over,
    });
    let calls = 0;
    server.use(
      api.mutation('SyncJobs', ({ variables }) => {
        requests.push({ operation: 'SyncJobs', variables });
        calls += 1;
        return HttpResponse.json({
          data: {
            syncJobs:
              calls === 1
                ? result({
                    warnings: [
                      'Searching without a key only covers Germany and nearby countries.',
                      'The Jobs API only covers the US, Canada, the UK, Australia and Germany, so it was skipped.',
                      'JSearch looks in one country a search: the first one you picked, or Germany if you picked none.',
                    ],
                    bySource: [
                      {
                        source: 'JOBHUNTER',
                        fetched: 100,
                        created: 60,
                        merged: 0,
                        skipped: null,
                        hasMore: true,
                      },
                    ],
                  })
                : calls === 2
                  ? result({ fetched: 40, created: 30, resumed: true })
                  : result({ fetched: 5, created: 5, hasMore: false, resumed: true }),
          },
        });
      }),
    );
    const user = userEvent.setup();
    renderBar();
    await typeTitle(user, 'Developer');
    await user.click(screen.getByRole('button', { name: 'Find jobs' }));
    expect(
      await screen.findByText('Searching without a key only covers Germany and nearby countries.'),
    ).toBeVisible();
    expect(
      screen.getByText(
        'JSearch looks in one country a search: the first one you picked, or Germany if you picked none.',
      ),
    ).toBeVisible();
    expect(
      screen.getByText(
        'The Jobs API only covers the US, Canada, the UK, Australia and Germany, so it was skipped.',
      ),
    ).toBeVisible();
    expect(screen.getByText('60 new jobs')).toBeVisible();

    // One button gets more from every board that has more; the alert adds it up.
    await user.click(screen.getByRole('button', { name: 'Get more jobs' }));
    expect(await screen.findByText('90 new jobs')).toBeVisible();
    expect(lastSearch()).toMatchObject({ source: 'JOBHUNTER', resume: true });
    expect(lastSearch()).not.toHaveProperty('extraSources');

    // The resumed run still had more; after the last one the button goes.
    await user.click(screen.getByRole('button', { name: 'Get more jobs' }));
    expect(await screen.findByText('95 new jobs')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Get more jobs' })).not.toBeInTheDocument();
  });

  it('says when no board covers the country, and Add key opens Extend job search', async () => {
    server.use(
      api.mutation('SyncJobs', () =>
        HttpResponse.json({
          errors: [
            {
              message: 'None of your job boards covers this country.',
              extensions: { apiCode: 'NO_BOARD_FOR_COUNTRY' },
            },
          ],
        }),
      ),
    );
    const user = userEvent.setup();
    renderBar();
    await typeTitle(user, 'Developer');
    await user.click(screen.getByRole('button', { name: 'Find jobs' }));
    expect(await screen.findByText('None of your job boards covers this country.')).toBeVisible();
    expect(screen.queryByText(/The search failed/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add key' }));
    expect(screen.getByRole('tab', { name: 'More boards' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it('takes a city only when one country is ticked', async () => {
    const user = userEvent.setup();
    renderBar();
    await typeTitle(user, 'Developer');
    const country = screen.getByRole('button', { name: 'Country: Worldwide' });
    await user.click(country);
    const list = screen.getByRole('group', { name: 'Country' });
    expect(within(list).getByRole('checkbox', { name: 'Worldwide' })).toBeChecked();
    await user.click(within(list).getByRole('checkbox', { name: 'Germany' }));
    const city = within(list).getByRole('textbox', { name: /City/ });
    await user.type(city, 'Berlin');
    expect(screen.getByRole('button', { name: 'Country: Germany · Berlin' })).toBeVisible();

    await user.click(within(list).getByRole('checkbox', { name: 'Austria' }));
    expect(screen.getByRole('button', { name: 'Country: 2 countries' })).toBeVisible();
    expect(city).toBeDisabled();
    expect(city).toHaveAttribute('placeholder', 'Pick one country first');

    // Every country is listed, A to Z under the common ones; typing narrows the list.
    expect(within(list).getByRole('checkbox', { name: 'Bahrain' })).toBeVisible();
    expect(within(list).getByText('All countries A to Z')).toBeVisible();
    await user.type(within(list).getByRole('searchbox'), 'fra');
    expect(within(list).queryByRole('checkbox', { name: 'Bahrain' })).toBeNull();
    expect(within(list).queryByRole('checkbox', { name: 'DACH' })).toBeNull();
    await user.click(within(list).getByRole('checkbox', { name: 'France' }));
    await user.click(within(list).getByRole('checkbox', { name: 'Austria' }));
    await user.click(within(list).getByRole('checkbox', { name: 'Germany' }));
    expect(screen.getByRole('button', { name: 'Country: France · Berlin' })).toBeVisible();
    await user.click(within(list).getByRole('checkbox', { name: 'France' }));
    expect(screen.getByRole('button', { name: 'Country: Worldwide' })).toBeVisible();

    // A region ticks all its countries at once, and shows by its name.
    await user.clear(within(list).getByRole('searchbox'));
    await user.click(within(list).getByRole('checkbox', { name: 'DACH' }));
    expect(within(list).getByRole('checkbox', { name: 'Austria' })).toBeChecked();
    expect(screen.getByRole('button', { name: 'Country: DACH' })).toBeVisible();
    await user.click(within(list).getByRole('checkbox', { name: 'Netherlands' }));
    expect(screen.getByRole('button', { name: 'Country: DACH + 1 country' })).toBeVisible();
    await user.click(within(list).getByRole('checkbox', { name: 'DACH' }));
    expect(screen.getByRole('button', { name: 'Country: Netherlands · Berlin' })).toBeVisible();
    await user.click(within(list).getByRole('checkbox', { name: 'Worldwide' }));
    expect(screen.getByRole('button', { name: 'Country: Worldwide' })).toBeVisible();

    await user.click(within(list).getByRole('checkbox', { name: 'Germany' }));
    await user.click(screen.getByRole('button', { name: 'Find jobs' }));
    await waitFor(() => {
      expect(lastSearch()).toMatchObject({ locations: ['Berlin'] });
    });
  });

  it('sends the filters, resets them, and saves the search under a name', async () => {
    const user = userEvent.setup();
    renderBar();
    await typeTitle(user, 'Data analyst');
    await user.click(screen.getByRole('button', { name: 'Advanced' }));
    expect(screen.getByRole('tab', { name: 'Filters' })).toHaveAttribute('aria-selected', 'true');

    await user.click(screen.getByRole('button', { name: 'Job type: Any' }));
    const types = screen.getByRole('group', { name: 'Job type' });
    await user.click(within(types).getByRole('checkbox', { name: 'Remote' }));
    expect(screen.getByRole('button', { name: 'Job type: Remote' })).toBeVisible();
    await user.click(within(types).getByRole('checkbox', { name: 'Full time' }));
    expect(screen.getByRole('button', { name: 'Job type: 2 types' })).toBeVisible();
    await user.click(within(types).getByRole('checkbox', { name: 'Remote' }));
    await user.click(within(types).getByRole('checkbox', { name: 'Remote' }));
    await user.type(screen.getByRole('spinbutton', { name: /Min. salary/ }), '50000');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Posted' }), '14');
    await user.type(
      screen.getByRole('textbox', { name: 'Leave out titles with' }),
      'senior{Enter}',
    );

    await user.click(panelFind());
    await waitFor(() => {
      expect(lastSearch()).toMatchObject({
        remoteOnly: true,
        employmentTypes: ['full-time'],
        excludeTitles: ['senior'],
        maxAgeDays: 14,
      });
    });

    await user.click(screen.getByRole('button', { name: 'Save as my search' }));
    await user.click(screen.getByRole('button', { name: 'Save the search' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Give the search a name.');
    await user.type(screen.getByRole('textbox', { name: 'Name of the search' }), 'Data remote');
    await user.click(screen.getByRole('button', { name: 'Save the search' }));
    expect(await screen.findByText('Saved in My searches.')).toBeVisible();
    const create = requests.find((r) => r.operation === 'CreateSavedSearch');
    expect(create?.variables['input']).toMatchObject({ name: 'Data remote', remoteOnly: true });

    await user.click(screen.getByRole('button', { name: 'Save as my search' }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await user.click(screen.getByRole('button', { name: 'Reset the filters' }));
    expect(screen.getByRole('button', { name: 'Job type: Any' })).toBeVisible();
    expect(screen.getByRole('spinbutton', { name: /Min. salary/ })).toHaveValue(null);
    await user.clear(screen.getByRole('spinbutton', { name: /Min. salary/ }));
  });

  it('needs a title before a search can be saved', async () => {
    const user = userEvent.setup();
    renderBar();
    await screen.findByRole('textbox', { name: 'Job title' });
    await user.click(screen.getByRole('button', { name: 'Advanced' }));
    await user.click(screen.getByRole('button', { name: 'Save as my search' }));
    await user.click(screen.getByRole('button', { name: 'Save the search' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Type at least one job title.');
  });

  it('searches the career pages of the companies you tick', async () => {
    const user = userEvent.setup();
    renderBar();
    await typeTitle(user, 'Backend');
    await user.click(screen.getByRole('button', { name: 'Advanced' }));
    await user.click(screen.getByRole('tab', { name: 'Companies' }));
    expect(screen.getAllByRole('button', { name: 'Search companies' })[0]).toBeVisible();
    await user.click(screen.getAllByRole('checkbox')[0] as HTMLElement);
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Search 1 company' }),
    );
    await waitFor(() => {
      expect(lastSearch()).toMatchObject({
        extraSources: ['COMPANY_BOARDS', 'ARBEITNOW'],
      });
    });
    expect((lastSearch()['boards'] as string[]).length).toBe(1);
  });

  it('adds one job from a link, or by typing it in', async () => {
    const user = userEvent.setup();
    renderBar();
    await user.click(await screen.findByRole('button', { name: 'Advanced' }));
    await user.click(screen.getByRole('tab', { name: 'Add job' }));
    expect(screen.queryByRole('textbox', { name: /Company/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'No link? Type it in' }));
    expect(screen.getByRole('textbox', { name: /Company/ })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Clear' }));
  });

  it('adds a key for more job boards right here', async () => {
    const user = userEvent.setup();
    renderBar();
    await user.click(await screen.findByRole('button', { name: 'Advanced' }));
    await user.click(screen.getByRole('tab', { name: 'More boards' }));
    expect(screen.getByText(/Your search already works without keys/)).toBeVisible();
    // The Jobs API comes first, before JobsPipe.
    const names = screen
      .getAllByRole('listitem')
      .map((item) => item.querySelector('span span')?.textContent);
    expect(names).toEqual(['The Jobs API', 'JobsPipe', 'JSearch', 'Adzuna']);
    expect(screen.getByText('Employer career sites · US, CA, UK, AU, DE')).toBeVisible();
    // The boards that need no key always run, so they are not listed.
    expect(screen.queryByText('Arbeitsagentur')).not.toBeInTheDocument();

    const add = screen.getAllByRole('button', { name: 'Add key' });
    await user.click(add[0] as HTMLElement);
    expect(await screen.findByPlaceholderText('Paste your The Jobs API key')).toBeVisible();
    // The key box opens right under its own board, not below the whole list.
    const first = screen.getAllByRole('listitem')[0] as HTMLElement;
    expect(within(first).getByPlaceholderText('Paste your The Jobs API key')).toBeVisible();
    expect(screen.getByRole('link', { name: /Get your key here \(14 days/ })).toHaveAttribute(
      'href',
      'https://thejobsapi.com/sign-up',
    );
    await user.click(screen.getByRole('button', { name: 'Close' }));
    await user.click(add[2] as HTMLElement);
    expect(await screen.findByText(/Paste your JSearch/i)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Close' }));
    await user.click(add[3] as HTMLElement);
    expect((await screen.findAllByText(/App ID/))[0]).toBeVisible();
    await user.click(add[1] as HTMLElement);
    await user.click(add[1] as HTMLElement);
  });

  it('uses a saved key by itself, and its switch pauses it without deleting it', async () => {
    boardKeys.push({
      kind: 'JSEARCH',
      last4: 'js00',
      model: null,
      credits: null,
      updatedAt: '2026-12-01T00:00:00.000Z',
      paused: false,
    });
    const user = userEvent.setup();
    renderBar();
    await typeTitle(user, 'Engineer');
    await user.click(screen.getByRole('button', { name: 'Advanced' }));
    await user.click(screen.getByRole('tab', { name: 'More boards' }));
    const on = await screen.findByRole('switch', { name: 'Use JSearch in Find jobs' });
    expect(on).toHaveAttribute('aria-checked', 'true');

    await user.click(screen.getAllByRole('button', { name: 'Find jobs' })[0] as HTMLElement);
    await waitFor(() => {
      expect(lastSearch()).toMatchObject({
        source: 'JSEARCH',
        extraSources: ['ARBEITSAGENTUR', 'ARBEITNOW'],
        countryCodes: ['DE'],
      });
    });

    await user.click(on);
    await waitFor(() => {
      expect(on).toHaveAttribute('aria-checked', 'false');
    });
    expect(requests).toContainEqual({
      operation: 'SetApiKeyPaused',
      variables: { kind: 'JSEARCH', paused: true },
    });
    await user.click(screen.getAllByRole('button', { name: 'Find jobs' })[0] as HTMLElement);
    await waitFor(() => {
      expect(lastSearch()).toMatchObject({ source: 'ARBEITSAGENTUR' });
    });
  });

  it('shows a lent JobsPipe key without a switch', async () => {
    server.use(
      api.query('MyPoolKey', () =>
        HttpResponse.json({
          data: {
            myPoolKey: {
              state: 'APPROVED',
              limit: 500,
              requestedAt: '2026-12-01T00:00:00.000Z',
              decidedAt: '2026-12-01T00:00:00.000Z',
              note: null,
              askAgainAt: null,
              credits: 480,
            },
          },
        }),
      ),
    );
    const user = userEvent.setup();
    renderBar();
    await user.click(await screen.findByRole('button', { name: 'Advanced' }));
    await user.click(screen.getByRole('tab', { name: 'More boards' }));
    expect(await screen.findByText('Lent key')).toBeVisible();
  });

  it('loads one of My searches into the line, also from the Quick panel and a link', async () => {
    savedSearches.push(SAVED);
    window.history.replaceState(null, '', '/jobs?edit=1');
    const user = userEvent.setup();
    renderBar();
    expect(await screen.findByRole('button', { name: 'Country: Germany · Berlin' })).toBeVisible();
    expect(screen.getByText('frontend')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'My saved searches (1)' }));
    const chip = screen.getByRole('button', { name: 'Frontend in Berlin' });
    expect(chip).toHaveAttribute('aria-pressed', 'true');
    await user.click(chip);
    expect(screen.queryByRole('button', { name: 'Frontend in Berlin' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'My saved searches (1)' }));
    await user.click(screen.getByRole('button', { name: 'Manage saved searches' }));
    expect(screen.queryByRole('button', { name: 'Manage saved searches' })).not.toBeInTheDocument();

    act(() => {
      editSavedSearch({ ...SAVED, name: 'Other', locations: [] });
    });
    expect(screen.getByRole('tab', { name: 'Filters' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Country: Germany' })).toBeVisible();

    // Saving under the same name updates that search.
    await user.click(screen.getByRole('button', { name: 'Save as my search' }));
    expect(screen.getByRole('textbox', { name: 'Name of the search' })).toHaveValue('Other');
    await user.click(screen.getByRole('button', { name: 'Save the search' }));
    await waitFor(() => {
      expect(requests.some((r) => r.operation === 'UpdateSavedSearch')).toBe(true);
    });
  });

  it('shows in German', async () => {
    renderBar('de');
    expect(await screen.findByRole('button', { name: 'Jobs finden' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Land: Weltweit' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Erweitert' })).toBeVisible();
  });
});
