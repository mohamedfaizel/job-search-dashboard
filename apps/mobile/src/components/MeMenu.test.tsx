import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Linking } from 'react-native';
import { fakeApi, user } from '../test/fakeApi';
import { renderApp } from '../test/render';
import { MeMenu } from './MeMenu';

jest.mock('expo-router', () => ({ router: { replace: jest.fn(), push: jest.fn() } }));

afterEach(() => {
  jest.restoreAllMocks();
  jest.mocked(router.push).mockClear();
});

function api() {
  return fakeApi({
    Me: () => ({ data: { me: user } }),
    LogOut: () => ({ data: { logOut: true } }),
  });
}

describe('MeMenu', () => {
  it('opens Profile, Resume and Settings, and Admin only for admins', async () => {
    api();
    await renderApp(<MeMenu />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Profile' }));
    expect(router.push).toHaveBeenCalledWith('/profile');
    await fireEvent.press(screen.getByRole('button', { name: 'Resume' }));
    expect(router.push).toHaveBeenCalledWith('/resume');
    await fireEvent.press(screen.getByRole('button', { name: 'Settings' }));
    expect(router.push).toHaveBeenCalledWith('/settings');
    expect(screen.queryByRole('button', { name: 'Admin' })).not.toBeOnTheScreen();
  });

  it('ends with the Bismillah and the dedication', async () => {
    api();
    await renderApp(<MeMenu />);
    expect(await screen.findByText('\uFDFD')).toBeOnTheScreen();
    expect(
      screen.getByText('In the name of Allah, the Most Gracious, the Most Merciful'),
    ).toBeOnTheScreen();
    expect(screen.getByText('Dedicated to')).toBeOnTheScreen();
    expect(screen.getByText('For my parents,')).toBeOnTheScreen();
    expect(screen.getByText('who taught me to keep going.')).toBeOnTheScreen();
    expect(screen.getByText('For my wife,')).toBeOnTheScreen();
    expect(screen.getByText('who walked every step with me.')).toBeOnTheScreen();
  });

  it('lists the video guides under the dedication and opens one in YouTube', async () => {
    const calls = fakeApi({
      Me: () => ({ data: { me: user } }),
      VideoGuides: () => ({
        data: {
          videoGuides: [
            { id: 4, youtubeId: 'AAAAAAAAAAA', title: 'Sign up', language: 'ALL', visible: true },
          ],
        },
      }),
    });
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await renderApp(<MeMenu />);
    expect(await screen.findByText('See how it works')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('link', { name: 'Play video 1: Sign up' }));
    expect(open).toHaveBeenCalledWith('https://www.youtube.com/watch?v=AAAAAAAAAAA');
    expect(calls.find((c) => c.operation === 'VideoGuides')?.variables).toEqual({ locale: 'en' });
  });

  it('shows no video section while there are no videos', async () => {
    api();
    await renderApp(<MeMenu />);
    await screen.findByText('Dedicated to');
    expect(screen.queryByText('See how it works')).not.toBeOnTheScreen();
  });

  it('opens All guides', async () => {
    api();
    await renderApp(<MeMenu />);
    await fireEvent.press(await screen.findByRole('button', { name: 'All guides' }));
    expect(router.push).toHaveBeenCalledWith('/guides');
  });

  it('shows Admin to an admin', async () => {
    fakeApi({ Me: () => ({ data: { me: { ...user, role: 'ADMIN' } } }) });
    await renderApp(<MeMenu />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Admin' }));
    expect(router.push).toHaveBeenCalledWith('/admin');
  });

  it('shows who you are and opens Account and Questions', async () => {
    api();
    await renderApp(<MeMenu />);
    expect(await screen.findByText('Ada')).toBeOnTheScreen();
    expect(screen.getByText('ada@example.com')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Account' }));
    expect(router.push).toHaveBeenCalledWith('/account');
    await fireEvent.press(screen.getByRole('button', { name: 'Questions and suggestions' }));
    expect(router.push).toHaveBeenCalledWith('/messages');
  });

  it('logs out and goes back to the login', async () => {
    const calls = api();
    await renderApp(<MeMenu />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Log out' }));
    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/login');
    });
    expect(calls.map((c) => c.operation)).toContain('LogOut');
  });
});
