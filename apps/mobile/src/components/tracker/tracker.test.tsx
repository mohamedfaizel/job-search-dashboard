import type { Application } from '@jobsearch/data';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { fakeApi, job } from '../../test/fakeApi';
import { renderApp } from '../../test/render';
import { TrackerScreen } from './TrackerScreen';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

afterEach(() => {
  jest.restoreAllMocks();
});

const app = (over: Partial<Application> & { id: string; title: string }): Application => ({
  status: 'APPLIED',
  updatedAt: '2026-12-10T10:00:00.000Z',
  followedUpAt: null,
  followUpDue: false,
  job: job({ id: over.id, title: over.title }),
  ...over,
});

const FUNNEL = {
  tracked: 4,
  applied: 3,
  interviews: 1,
  offers: 0,
  rejected: 1,
  waiting: 2,
  responseRate: 0.25,
  interviewRate: null,
  offerRate: null,
  medianDaysToReply: null,
  appliedLast7Days: 1,
};

function api(apps: Application[], over: Parameters<typeof fakeApi>[0] = {}) {
  return fakeApi({
    MyApplications: () => ({ data: { myApplications: apps } }),
    Funnel: () => ({ data: { funnel: FUNNEL } }),
    ...over,
  });
}

describe('TrackerScreen', () => {
  it('shows the funnel and a folding section per status', async () => {
    api([
      app({ id: '1', title: 'Data Engineer' }),
      app({ id: '2', title: 'BI Analyst', status: 'REJECTED' }),
    ]);
    await renderApp(<TrackerScreen />);
    expect(
      await screen.findByText('Applied 3 · Interviews 1 · Offers 0 · 25% replied'),
    ).toBeOnTheScreen();
    expect(screen.getByText('Data Engineer')).toBeOnTheScreen();
    // Rejected starts folded.
    expect(screen.queryByText('BI Analyst')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Rejected, 1 job' }));
    expect(screen.getByText('BI Analyst')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Applied, 1 job' }));
    expect(screen.queryByText('Data Engineer')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: /^BI Analyst/ }));
    expect(router.push).toHaveBeenCalledWith('/job/2');
  });

  it('marks a follow-up done and moves a job', async () => {
    const calls = api([app({ id: '1', title: 'Data Engineer', followUpDue: true })], {
      MarkFollowedUp: () => ({ errors: [{ message: 'Try later.' }] }),
      UpdateJobStatus: () => ({
        data: { updateJobStatus: { id: '1', applicationStatus: 'INTERVIEWING' } },
      }),
    });
    await renderApp(<TrackerScreen />);
    expect(await screen.findByText('Time to follow up')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'I followed up' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Try later/);
    await fireEvent.press(screen.getByRole('button', { name: 'Move' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Interviewing' }));
    await waitFor(() => {
      expect(calls).toContainEqual({
        operation: 'UpdateJobStatus',
        variables: { id: '1', status: 'INTERVIEWING' },
      });
    });
  });

  it('says how to start when the tracker is empty, and shows load errors', async () => {
    api([]);
    await renderApp(<TrackerScreen />);
    expect(await screen.findByText('Nothing on your tracker yet')).toBeOnTheScreen();
    fakeApi({
      MyApplications: () => ({ errors: [{ message: 'Server is down.' }] }),
      Funnel: () => ({ errors: [{ message: 'Server is down.' }] }),
    });
    await renderApp(<TrackerScreen />);
    expect(await screen.findByRole('alert', {}, { timeout: 5000 })).toHaveTextContent(
      /Server is down/,
    );
  });
});
