import type { ApplicationStatus } from '@jobsearch/data';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { fakeApi, job, user } from '../test/fakeApi';
import { renderApp } from '../test/render';
import { JobHeaderActions } from './JobHeaderActions';

jest.mock('expo-router', () => ({ router: { back: jest.fn() } }));

afterEach(() => {
  jest.restoreAllMocks();
});

function api(status: ApplicationStatus) {
  return fakeApi({
    Me: () => ({ data: { me: user } }),
    Job: () => ({
      data: { job: job({ id: '7', title: 'Data Engineer', applicationStatus: status }) },
    }),
    UpdateJobStatus: (v) => ({
      data: { updateJobStatus: { id: v['id'], applicationStatus: v['status'] } },
    }),
    HideJob: () => ({ data: { hideJob: true } }),
  });
}

describe('JobHeaderActions', () => {
  it('bookmarks a job', async () => {
    const calls = api('NONE');
    await renderApp(<JobHeaderActions id="7" />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Bookmark' }));
    await waitFor(() => {
      expect(calls).toContainEqual({
        operation: 'UpdateJobStatus',
        variables: { id: '7', status: 'SAVED' },
      });
    });
  });

  it('removes a bookmark', async () => {
    const calls = api('SAVED');
    await renderApp(<JobHeaderActions id="7" />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Remove bookmark' }));
    await waitFor(() => {
      expect(calls).toContainEqual({
        operation: 'UpdateJobStatus',
        variables: { id: '7', status: 'NONE' },
      });
    });
  });

  it('cannot bookmark a job already on the tracker', async () => {
    api('APPLIED');
    await renderApp(<JobHeaderActions id="7" />);
    expect(await screen.findByRole('button', { name: 'Bookmark' })).toBeDisabled();
  });

  it('hides the job and goes back to the list', async () => {
    const calls = api('NONE');
    await renderApp(<JobHeaderActions id="7" />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Hide' }));
    expect(router.back).toHaveBeenCalled();
    await waitFor(() => {
      expect(calls).toContainEqual({ operation: 'HideJob', variables: { id: '7' } });
    });
  });
});
