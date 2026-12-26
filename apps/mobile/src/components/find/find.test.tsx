import type { SavedSearch } from '@jobsearch/data';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';
import { fakeApi } from '../../test/fakeApi';
import { renderApp } from '../../test/render';
import { SavedSearchList } from './SavedSearchList';
import { SearchTipsCard } from './SearchTipsCard';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(() => Promise.resolve(true)) }));

afterEach(() => {
  jest.restoreAllMocks();
});

/** A saved search with only what the Find tab reads; the rest is empty. */
function search(over: Partial<SavedSearch> = {}): SavedSearch {
  return {
    id: 4,
    name: 'Data jobs Berlin',
    source: 'ARBEITSAGENTUR',
    extraSources: ['JOBHUNTER'],
    boards: [],
    titles: [],
    skills: [],
    countryCodes: [],
    locations: [],
    languages: [],
    skipFluentGerman: false,
    remoteOnly: false,
    excludeTitles: [],
    employmentTypes: [],
    minSalaryEur: null,
    maxAgeDays: 7,
    pageSize: 50,
    maxPages: 1,
    onlyNew: true,
    schedule: 'DAILY',
    runAt: '08:00',
    nextRunAt: null,
    scheduleNote: null,
    autopilot: false,
    autoQueueFitMin: 70,
    autoQueueNeedsVisa: false,
    autoHideFitBelow: 0,
    autoQueueMaxPerDay: 5,
    autoKits: false,
    kitScoreTarget: 85,
    kitUseMaster: true,
    kitMasterMin: 90,
    kitWriteResume: true,
    kitWriteCover: true,
    kitWriteAnswers: true,
    kitRewrite: true,
    lastKitRun: null,
    createdAt: '2026-12-01T08:00:00.000Z',
    lastRun: null,
    ...over,
  };
}

const lastRun = {
  id: 1,
  startedAt: '2026-12-12T08:00:00.000Z',
  created: 3,
} as unknown as SavedSearch['lastRun'];

describe('SavedSearchList', () => {
  it('shows each saved search with its places, last run and schedule', async () => {
    fakeApi({
      SavedSearches: () => ({
        data: { savedSearches: [search({ lastRun }), search({ id: 5, name: 'Remote' })] },
      }),
    });
    await renderApp(<SavedSearchList />);
    expect(await screen.findByText('Data jobs Berlin')).toBeOnTheScreen();
    expect(screen.getAllByText('Arbeitsagentur, JobsPipe')).toHaveLength(2);
    expect(screen.getByText(/^Last run .*: 3 new jobs$/)).toBeOnTheScreen();
    expect(screen.getByText('Not run yet')).toBeOnTheScreen();
    expect(screen.getAllByRole('radio', { name: 'Daily' })[0]).toBeChecked();
    expect(
      screen.getByText('To change the words of a saved search, use the web app.'),
    ).toBeOnTheScreen();
  });

  it('says how to start when there is no saved search', async () => {
    fakeApi({ SavedSearches: () => ({ data: { savedSearches: [] } }) });
    await renderApp(<SavedSearchList />);
    expect(await screen.findByText('No saved searches yet')).toBeOnTheScreen();
  });

  it('shows the error when the searches could not load', async () => {
    fakeApi({ SavedSearches: () => ({ errors: [{ message: 'Server is down.' }] }) });
    await renderApp(<SavedSearchList />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/Server is down/);
  });

  it('runs a search now and says how many jobs it found', async () => {
    const calls = fakeApi({
      SavedSearches: () => ({ data: { savedSearches: [search()] } }),
      RunSavedSearch: () => ({ data: { runSavedSearch: { created: 2 } } }),
    });
    await renderApp(<SavedSearchList />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Run now' }));
    expect(await screen.findByText('Done: 2 new jobs')).toBeOnTheScreen();
    expect(calls).toContainEqual({
      operation: 'RunSavedSearch',
      variables: { id: 4, resume: false },
    });
  });

  it('changes the schedule and keeps the time', async () => {
    const calls = fakeApi({
      SavedSearches: () => ({ data: { savedSearches: [search()] } }),
      SetSavedSearchSchedule: () => ({
        data: { setSavedSearchSchedule: search({ schedule: 'WEEKDAYS' }) },
      }),
    });
    await renderApp(<SavedSearchList />);
    await fireEvent.press(await screen.findByRole('radio', { name: 'Weekdays' }));
    await waitFor(() => {
      expect(calls).toContainEqual({
        operation: 'SetSavedSearchSchedule',
        variables: { id: 4, input: { schedule: 'WEEKDAYS', runAt: '08:00' } },
      });
    });
  });

  it('turns Autopilot on with the search’s own rules', async () => {
    const calls = fakeApi({
      SavedSearches: () => ({ data: { savedSearches: [search()] } }),
      SetSavedSearchAutopilot: () => ({
        data: { setSavedSearchAutopilot: search({ autopilot: true }) },
      }),
    });
    await renderApp(<SavedSearchList />);
    expect(
      await screen.findByText('Adds jobs with Fit 70% or more to the Apply queue, up to 5 a day'),
    ).toBeOnTheScreen();
    await fireEvent(screen.getByLabelText('Autopilot'), 'valueChange', true);
    await waitFor(() => {
      expect(calls).toContainEqual({
        operation: 'SetSavedSearchAutopilot',
        variables: {
          id: 4,
          input: {
            autopilot: true,
            autoQueueFitMin: 70,
            autoQueueNeedsVisa: false,
            autoHideFitBelow: 0,
            autoQueueMaxPerDay: 5,
            autoKits: false,
            kitScoreTarget: 85,
          },
        },
      });
    });
  });

  it('picks how Autopilot writes kits: rewrite the resume, and which parts', async () => {
    const calls = fakeApi({
      SavedSearches: () => ({
        data: { savedSearches: [search({ autopilot: true, autoKits: true })] },
      }),
      SetSavedSearchAutopilot: () => ({
        data: { setSavedSearchAutopilot: search({ autopilot: true, autoKits: true }) },
      }),
    });
    await renderApp(<SavedSearchList />);
    expect(await screen.findByRole('radio', { name: 'Rewrite my resume' })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('radio', { name: 'Write a new one' }));
    await waitFor(() => {
      expect(calls).toContainEqual({
        operation: 'SetSavedSearchAutopilot',
        variables: { id: 4, input: expect.objectContaining({ kitRewrite: false }) as object },
      });
    });
    await fireEvent(screen.getByLabelText('Cover letter'), 'valueChange', true);
    await waitFor(() => {
      expect(calls).toContainEqual({
        operation: 'SetSavedSearchAutopilot',
        variables: { id: 4, input: expect.objectContaining({ kitWriteCover: true }) as object },
      });
    });
  });

  it('shows an error from a run', async () => {
    fakeApi({
      SavedSearches: () => ({ data: { savedSearches: [search()] } }),
      RunSavedSearch: () => ({ errors: [{ message: 'No credits left.' }] }),
    });
    await renderApp(<SavedSearchList />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Run now' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/No credits left/);
  });
});

describe('Alert emails', () => {
  async function openAlerts(answer: Parameters<typeof fakeApi>[0][string]) {
    const calls = fakeApi({
      SavedSearches: () => ({ data: { savedSearches: [search()] } }),
      AlertSetup: answer,
    });
    await renderApp(<SavedSearchList />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Alert emails' }));
    return calls;
  }

  it('lists each board, and opens it to set up an alert', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const calls = await openAlerts(() => ({
      data: {
        alertSetup: [
          { board: 'stepstone', name: 'StepStone', emails: 2, jobs: 5, url: 'https://s.example' },
          { board: 'indeed', name: 'Indeed', emails: 0, jobs: 0, url: 'https://i.example' },
        ],
      },
    }));
    expect(await screen.findByText('StepStone · 2 emails, 5 jobs added')).toBeOnTheScreen();
    expect(screen.getByText('Indeed · Not set up yet')).toBeOnTheScreen();
    expect(calls).toContainEqual({ operation: 'AlertSetup', variables: { searchId: 4 } });
    await fireEvent.press(screen.getAllByRole('link')[1]!);
    expect(open).toHaveBeenCalledWith('https://i.example');
  });

  it('says when no board sends alerts for the search', async () => {
    await openAlerts(() => ({ data: { alertSetup: [] } }));
    expect(
      await screen.findByText('No job board sends alert emails for this search.'),
    ).toBeOnTheScreen();
  });

  it('says when the alerts could not load, and closes again', async () => {
    await openAlerts(() => ({ errors: [{ message: 'Gmail is not connected.' }] }));
    expect(await screen.findByText('Could not load the alert emails.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Alert emails' }));
    expect(screen.queryByText('Could not load the alert emails.')).not.toBeOnTheScreen();
  });
});

describe('Search tuner in Job Market', () => {
  const tips = [
    { kind: 'FLUENT_GERMAN', value: '', hidden: 6, total: 7 },
    { kind: 'TITLE_WORD', value: 'senior', hidden: 5, total: 5 },
  ];

  it('asks about each tip and sends yes or no', async () => {
    const calls = fakeApi({
      SavedSearches: () => ({ data: { savedSearches: [] } }),
      SearchTips: () => ({ data: { searchTips: tips } }),
      AnswerSearchTip: () => ({ data: { answerSearchTip: true } }),
    });
    await renderApp(<SearchTipsCard />);
    expect(await screen.findByText('Tips from the jobs you hid')).toBeOnTheScreen();
    expect(screen.getByText('Skip jobs that need more German than you have?')).toBeOnTheScreen();
    expect(screen.getByText('Skip titles with "senior"?')).toBeOnTheScreen();
    expect(screen.getByText('You hid 6 of 7 such jobs.')).toBeOnTheScreen();

    await fireEvent.press(screen.getAllByRole('button', { name: 'Yes' })[1]!);
    await waitFor(() => {
      expect(calls).toContainEqual({
        operation: 'AnswerSearchTip',
        variables: { input: { kind: 'TITLE_WORD', value: 'senior', accept: true } },
      });
    });
    await fireEvent.press(screen.getAllByRole('button', { name: 'No' })[0]!);
    await waitFor(() => {
      expect(calls).toContainEqual({
        operation: 'AnswerSearchTip',
        variables: { input: { kind: 'FLUENT_GERMAN', value: '', accept: false } },
      });
    });
  });

  it('shows the error when an answer could not be saved', async () => {
    fakeApi({
      SavedSearches: () => ({ data: { savedSearches: [] } }),
      SearchTips: () => ({ data: { searchTips: tips.slice(1) } }),
      AnswerSearchTip: () => ({ errors: [{ message: 'Could not save.' }] }),
    });
    await renderApp(<SearchTipsCard />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Yes' }));
    expect(await screen.findByText(/Could not save/)).toBeOnTheScreen();
  });
});
