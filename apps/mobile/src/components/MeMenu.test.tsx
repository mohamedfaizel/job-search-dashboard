import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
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
