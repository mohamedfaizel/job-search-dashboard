import { fireEvent, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { fakeApi, user } from '../test/fakeApi';
import { renderApp } from '../test/render';
import { GuideList } from './GuideList';

jest.mock('expo-router', () => ({ router: { replace: jest.fn(), push: jest.fn() } }));

afterEach(() => {
  jest.restoreAllMocks();
  jest.mocked(router.push).mockClear();
});

describe('GuideList', () => {
  it('lists the phone guides by group, without admin or web-only guides', async () => {
    fakeApi({ Me: () => ({ data: { me: user } }) });
    await renderApp(<GuideList />);
    expect(await screen.findByRole('header', { name: 'Keys and AI' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Add your AI key' })).toBeOnTheScreen();
    expect(screen.queryByRole('header', { name: 'Admin' })).not.toBeOnTheScreen();
    expect(screen.queryByText('Let Claude in Chrome fill forms')).not.toBeOnTheScreen();
  });

  it('shows admin guides to an admin', async () => {
    fakeApi({ Me: () => ({ data: { me: { ...user, role: 'ADMIN' } } }) });
    await renderApp(<GuideList />);
    expect(await screen.findByRole('header', { name: 'Admin' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Turn on People step by step' })).toBeOnTheScreen();
  });

  it('opens a guide with its steps and a button to the right screen', async () => {
    fakeApi({ Me: () => ({ data: { me: user } }) });
    await renderApp(<GuideList />);
    const guide = await screen.findByRole('button', { name: 'Add your AI key' });
    await fireEvent.press(guide);
    expect(screen.getByText(/Paste it in Me › Settings › API keys/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('link', { name: /Open Me › Settings › API keys/ }));
    expect(router.push).toHaveBeenCalledWith('/settings');
    await fireEvent.press(guide);
    expect(screen.queryByText(/Paste it in Me › Settings › API keys/)).not.toBeOnTheScreen();
  });

  it('filters by the search words and says when nothing matches', async () => {
    fakeApi({ Me: () => ({ data: { me: user } }) });
    await renderApp(<GuideList />);
    const search = await screen.findByLabelText('Search guides');
    await fireEvent.changeText(search, 'openai');
    expect(screen.getByRole('button', { name: 'Add your OpenAI key' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Add your AI key' })).not.toBeOnTheScreen();
    await fireEvent.changeText(search, 'zzzz');
    expect(screen.getByText('No guide matches “zzzz”.')).toBeOnTheScreen();
  });
});
