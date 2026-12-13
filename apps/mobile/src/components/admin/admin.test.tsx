import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { fakeApi } from '../../test/fakeApi';
import { renderApp } from '../../test/render';
import { AdminScreen } from './AdminScreen';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(() => Promise.resolve(true)) }));

afterEach(() => {
  jest.restoreAllMocks();
});

const OVERVIEW = {
  users: 12,
  newThisWeek: 2,
  activeThisWeek: 5,
  withJobKey: 4,
  importsToday: 9,
  jobsAddedToday: 30,
  jobsRemovedLastNight: 1,
  week: [],
  health: [],
};
const pool = (free: number) => ({
  free,
  assigned: 0,
  empty: 0,
  limit: 500,
  autoApprove: false,
  keys: [],
  requests: [{ id: 7, name: 'Bob', email: 'bob@example.com', createdAt: '2026-12-12T08:00:00Z' }],
});

describe('AdminScreen', () => {
  it('shows today’s counts and lends or refuses a key', async () => {
    const calls = fakeApi({
      AdminOverview: () => ({ data: { adminOverview: OVERVIEW } }),
      KeyPool: () => ({ data: { keyPool: pool(1) } }),
      ApproveKeyRequest: () => ({ data: { approveKeyRequest: pool(0) } }),
      DenyKeyRequest: () => ({ errors: [{ message: 'Already answered.' }] }),
    });
    await renderApp(<AdminScreen />);
    expect(await screen.findByText('Users')).toBeOnTheScreen();
    expect(screen.getByText('12')).toBeOnTheScreen();
    expect(screen.getByText('1 free key in the pool.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Lend Bob a key' }));
    await waitFor(() => {
      expect(calls).toContainEqual({ operation: 'ApproveKeyRequest', variables: { id: 7 } });
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Say no to Bob' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Already answered/);
    expect(calls).toContainEqual({ operation: 'DenyKeyRequest', variables: { input: { id: 7 } } });
  });

  it('says when nobody waits, and shows load errors', async () => {
    fakeApi({
      AdminOverview: () => ({ errors: [{ message: 'Admins only.' }] }),
      KeyPool: () => ({ data: { keyPool: { ...pool(0), requests: [] } } }),
    });
    await renderApp(<AdminScreen />);
    expect(await screen.findByText('Nobody is waiting for a key.')).toBeOnTheScreen();
    expect(await screen.findByText(/Admins only/)).toBeOnTheScreen();
  });
});
