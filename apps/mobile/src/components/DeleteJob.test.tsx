import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { fakeApi, user } from '../test/fakeApi';
import { renderApp } from '../test/render';
import { DeleteJob } from './DeleteJob';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), back: jest.fn() } }));

afterEach(() => {
  jest.clearAllMocks();
});

const impact = (over: Record<string, number> = {}) => ({
  jobs: 1,
  untouched: 1,
  tracked: 0,
  kits: 0,
  contacts: 0,
  messages: 0,
  ...over,
});

describe('DeleteJob', () => {
  it('asks first, lists what goes with it, and goes back to the list after deleting', async () => {
    const calls = fakeApi({
      Me: () => ({ data: { me: user } }),
      JobDeleteImpact: () => ({
        data: { jobDeleteImpact: impact({ untouched: 0, tracked: 1, kits: 2, contacts: 1 }) },
      }),
      DeleteJobs: () => ({ data: { deleteJobs: 1 } }),
    });
    await renderApp(<DeleteJob jobId="7" />);

    await fireEvent.press(screen.getByRole('button', { name: '🗑 Delete job' }));
    expect(screen.getByText('Delete this job for good?')).toBeOnTheScreen();
    expect(await screen.findByText('• Your tracker status and its steps')).toBeOnTheScreen();
    expect(screen.getByText('• 2 apply kits')).toBeOnTheScreen();
    expect(screen.getByText('• Link to 1 People contact (the person stays)')).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: '✓ Delete' }));
    await waitFor(() => {
      expect(router.back).toHaveBeenCalled();
    });
    expect(calls).toContainEqual({ operation: 'DeleteJobs', variables: { ids: ['7'] } });
  });

  it('says nothing else goes with an untouched job, and Keep closes the question', async () => {
    const calls = fakeApi({
      Me: () => ({ data: { me: user } }),
      JobDeleteImpact: () => ({ data: { jobDeleteImpact: impact() } }),
    });
    await renderApp(<DeleteJob jobId="7" />);
    await fireEvent.press(screen.getByRole('button', { name: '🗑 Delete job' }));
    expect(
      await screen.findByText('You never acted on this job. Nothing else goes with it.'),
    ).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: '✕ Keep' }));
    expect(screen.getByRole('button', { name: '🗑 Delete job' })).toBeOnTheScreen();
    expect(calls.some((c) => c.operation === 'DeleteJobs')).toBe(false);
  });

  it('says when it cannot check or cannot delete', async () => {
    fakeApi({
      Me: () => ({ data: { me: user } }),
      JobDeleteImpact: () => ({ errors: [{ message: 'Server is down' }] }),
    });
    await renderApp(<DeleteJob jobId="7" />);
    await fireEvent.press(screen.getByRole('button', { name: '🗑 Delete job' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Server is down/);

    fakeApi({
      Me: () => ({ data: { me: user } }),
      JobDeleteImpact: () => ({ data: { jobDeleteImpact: impact() } }),
      DeleteJobs: () => ({ errors: [{ message: 'No database' }] }),
    });
    await fireEvent.press(screen.getByRole('button', { name: '✕ Keep' }));
    await fireEvent.press(screen.getByRole('button', { name: '🗑 Delete job' }));
    await screen.findByText(/You never acted/);
    await fireEvent.press(screen.getByRole('button', { name: '✓ Delete' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/No database/);
    expect(router.back).not.toHaveBeenCalled();
  });
});
