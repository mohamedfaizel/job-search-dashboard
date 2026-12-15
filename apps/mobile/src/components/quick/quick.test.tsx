import { fireEvent, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { fakeApi } from '../../test/fakeApi';
import { pickFromMenu } from '../../test/menu';
import { renderApp } from '../../test/render';
import { QuickButton } from '../QuickButton';
import { QuickPanel } from './QuickPanel';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(() => Promise.resolve(true)) }));

afterEach(() => {
  jest.restoreAllMocks();
});

function api(oneClick = 2, queued = 1) {
  return fakeApi({
    ChromeJobs: () => ({ data: { chromeJobs: { total: oneClick, batch: [] } } }),
    ApplyQueue: () => ({
      data: {
        myApplyQueue: Array.from({ length: queued }, (_, i) => ({
          jobId: String(i + 1),
          title: 'Data Engineer',
          company: 'HelloFresh',
          url: null,
          ready: false,
          addedAt: '2026-12-01T10:00:00.000Z',
          number: i + 1,
        })),
      },
    }),
    SavedSearches: () => ({ data: { savedSearches: [] } }),
    KitRun: () => ({ data: { kitRun: null } }),
    ApplyQueuePrompt: () => ({ data: { applyQueuePrompt: { prompt: '', jobIds: [] } } }),
    SkipRules: () => ({ data: { skipRules: { titles: [] } } }),
  });
}

describe('Quick panel', () => {
  it('counts what waits on the gold button and opens the panel', async () => {
    api();
    await renderApp(<QuickButton />);
    const button = await screen.findByRole('button', { name: 'Quick panel, 3 waiting' });
    await fireEvent.press(button);
    expect(router.push).toHaveBeenCalledWith('/quick');
  });

  it('has no count when nothing waits', async () => {
    api(0, 0);
    await renderApp(<QuickButton />);
    expect(await screen.findByRole('button', { name: 'Quick panel' })).toBeOnTheScreen();
  });

  it('switches between One click, Apply queue and Saved searches', async () => {
    api();
    await renderApp(<QuickPanel />);
    expect(await screen.findByRole('button', { name: 'Quick panel: One click' })).toBeOnTheScreen();
    await pickFromMenu('Quick panel', 'Saved searches');
    expect(await screen.findByText('No saved searches yet')).toBeOnTheScreen();
    await pickFromMenu('Quick panel', 'Apply queue');
    expect(
      await screen.findByRole('button', { name: 'Quick panel: Apply queue' }),
    ).toBeOnTheScreen();
  });

  it('can open on Saved searches', async () => {
    api();
    await renderApp(<QuickPanel start="searches" />);
    expect(await screen.findByText('No saved searches yet')).toBeOnTheScreen();
  });
});
