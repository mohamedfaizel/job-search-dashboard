import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { fakeApi } from '../../test/fakeApi';
import { renderApp } from '../../test/render';
import { MarketScreen } from './MarketScreen';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn() } }));

afterEach(() => {
  jest.restoreAllMocks();
  jest.mocked(router.push).mockClear();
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

function api(over: Parameters<typeof fakeApi>[0] = {}) {
  return fakeApi({
    MyApiKeys: () => ({ data: { myApiKeys: [{ kind: 'JSEARCH', last4: 'a9F2' }] } }),
    MyPoolKey: () => ({
      data: { myPoolKey: { state: 'NONE', requestedAt: null, note: null, askAgainAt: null } },
    }),
    SearchTips: () => ({ data: { searchTips: [] } }),
    ...over,
  });
}

/** Types a word into a chip box and presses its +. */
async function addChip(label: string, text: string) {
  await fireEvent.changeText(screen.getByLabelText(label), text);
  await fireEvent.press(screen.getByRole('button', { name: `Add to ${label}` }));
}

describe('MarketScreen', () => {
  it('builds a search from chips, similar titles and sources, and runs it', async () => {
    const calls = api({ SyncJobs: () => ({ data: { syncJobs: RESULT } }) });
    await renderApp(<MarketScreen />);
    const search = await screen.findByRole('button', { name: 'Search' });
    expect(search).toBeDisabled();
    expect(screen.getByText('Add at least one job title.')).toBeOnTheScreen();
    await addChip('Job titles', 'Data Analyst, Data Analyst');
    await fireEvent.press(screen.getByRole('button', { name: 'Add BI Analyst' }));
    await addChip('Skills', 'SQL');
    await fireEvent.press(screen.getByRole('button', { name: 'Country: Germany' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Austria' }));
    await addChip('City (optional)', 'Vienna');
    await fireEvent.press(screen.getByRole('button', { name: 'Remove SQL' }));
    // JSearch has your key; JobsPipe needs one first.
    await waitFor(() => {
      expect(screen.getByRole('checkbox', { name: /JobsPipe/ })).toBeDisabled();
    });
    await fireEvent.press(screen.getByRole('checkbox', { name: /JSearch/ }));
    await fireEvent.press(screen.getByRole('checkbox', { name: /Arbeitnow/ }));
    await fireEvent.press(screen.getByRole('radio', { name: '3 days' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Search' }));
    expect(await screen.findByText('Found 12 jobs, 5 new.')).toBeOnTheScreen();
    expect(screen.getByText('lever:n26: 404 Not Found')).toBeOnTheScreen();
    expect(calls).toContainEqual({
      operation: 'SyncJobs',
      variables: {
        input: {
          source: 'JSEARCH',
          extraSources: ['ARBEITSAGENTUR'],
          titles: ['Data Analyst', 'BI Analyst'],
          countryCodes: ['AT'],
          locations: ['Vienna'],
          maxAgeDays: 3,
          pageSize: 25,
          maxPages: 1,
          onlyNew: true,
        },
      },
    });
    await fireEvent.press(screen.getByRole('button', { name: 'See them in My Jobs' }));
    expect(router.push).toHaveBeenCalledWith('/');
  });

  it('asks for a career page, then saves the search by name', async () => {
    const calls = api({
      CreateSavedSearch: () => ({ data: { createSavedSearch: { id: 9 } } }),
    });
    await renderApp(<MarketScreen />);
    await addChip('Job titles', 'Zookeeper');
    await fireEvent.press(await screen.findByRole('checkbox', { name: /Company career pages/ }));
    expect(screen.getByText('Add at least one career page.')).toBeOnTheScreen();
    await addChip('Company career pages', 'lever:zoo');
    await fireEvent.press(screen.getByRole('button', { name: 'Save search' }));
    const name = screen.getByLabelText('Name of the saved search');
    expect(name).toHaveDisplayValue('Zookeeper');
    await fireEvent.changeText(name, 'Zoo jobs');
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(/^Saved\./)).toBeOnTheScreen();
    expect(calls.find((c) => c.operation === 'CreateSavedSearch')?.variables).toMatchObject({
      input: { name: 'Zoo jobs', boards: ['lever:zoo'], titles: ['Zookeeper'] },
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Saved searches' }));
    expect(router.push).toHaveBeenCalledWith('/quick?panel=searches');
  });

  it('shows why a search or save failed', async () => {
    api({
      SyncJobs: () => ({ errors: [{ message: 'Arbeitsagentur is down.' }] }),
      CreateSavedSearch: () => ({ errors: [{ message: 'Too many saved searches.' }] }),
    });
    await renderApp(<MarketScreen />);
    await addChip('Job titles', 'Data Analyst');
    await fireEvent.press(screen.getByRole('button', { name: 'Search' }));
    expect(await screen.findByText(/Arbeitsagentur is down/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Save search' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(/Too many saved searches/)).toBeOnTheScreen();
  });

  it('stops at five titles and opens Settings for a missing key', async () => {
    api({ MyApiKeys: () => ({ data: { myApiKeys: [] } }) });
    await renderApp(<MarketScreen />);
    await addChip('Job titles', 'A, B, C, D, E, F');
    expect(screen.getByText(/^5 at most/)).toBeOnTheScreen();
    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: 'Add key' })).toHaveLength(3);
    });
    await fireEvent.press(screen.getAllByRole('button', { name: 'Add key' })[0]!);
    expect(router.push).toHaveBeenCalledWith('/settings');
  });

  it('adds a job from a pasted link', async () => {
    const calls = api({
      ReadJobPage: () => ({ errors: [{ message: 'Could not read the page.' }] }),
    });
    await renderApp(<MarketScreen />);
    const add = screen.getByRole('button', { name: 'Add' });
    expect(add).toBeDisabled();
    await fireEvent.changeText(
      screen.getByLabelText('Link to the job ad'),
      'https://jobs.example.com/1',
    );
    await fireEvent.press(add);
    await waitFor(() => {
      expect(calls).toContainEqual({
        operation: 'ReadJobPage',
        variables: { url: 'https://jobs.example.com/1' },
      });
    });
  });
});
