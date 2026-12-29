import { setFilterValues, useAppDispatch } from '@jobsearch/data';
import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { fakeApi, job, user } from '../test/fakeApi';
import { pickFromMenu } from '../test/menu';
import { renderApp } from '../test/render';
import { JobList, PAGE_SIZE } from './JobList';

jest.mock('expo-router', () => ({ router: { replace: jest.fn(), push: jest.fn() } }));

afterEach(() => {
  jest.restoreAllMocks();
});

const jobs = [
  job({
    id: '1',
    title: 'Data Engineer',
    company: { id: 1, name: 'HelloFresh', logoUrl: null },
    city: 'Berlin',
    workplace: 'HYBRID',
    fitScore: 82,
    createdAt: '2026-11-08T09:00:00.000Z',
  }),
  job({ id: '2', title: 'BI Analyst', fitScore: null, createdAt: '2026-11-01T09:00:00.000Z' }),
];

function api(locale = 'en', total = jobs.length) {
  return fakeApi({
    Me: () => ({ data: { me: { ...user, locale } } }),
    // Your last visit: jobs added after it are New.
    StartJobsVisit: () => ({ data: { startJobsVisit: '2026-11-05T00:00:00.000Z' } }),
    JobsPage: (v) => ({
      data: { jobsPage: { items: jobs, total, page: 1, pageSize: v['pageSize'] } },
    }),
    LogOut: () => ({ data: { logOut: true } }),
  });
}

describe('JobList', () => {
  it('lists your jobs newest first with Fit % and a New badge', async () => {
    const calls = api();
    await renderApp(<JobList />);
    expect(await screen.findByText('Data Engineer')).toBeOnTheScreen();
    expect(screen.getByText(/^2 jobs ·/)).toBeOnTheScreen();
    expect(screen.getByText('HelloFresh')).toBeOnTheScreen();
    expect(screen.getByText('Berlin · Hybrid')).toBeOnTheScreen();
    expect(screen.getByText('Fit 82%')).toBeOnTheScreen();
    expect(screen.getByText('Fit –')).toBeOnTheScreen();
    await waitFor(() => {
      const row = screen.getByRole('button', { name: /Data Engineer/ });
      expect(within(row).getByText('New')).toBeOnTheScreen();
    });
    expect(
      within(screen.getByRole('button', { name: /BI Analyst/ })).queryByText('New'),
    ).toBeNull();
    expect(calls).toContainEqual({
      operation: 'JobsPage',
      variables: { page: 1, pageSize: PAGE_SIZE, sort: { field: 'POSTED_AT', direction: 'DESC' } },
    });
  });

  it('shows more when you scroll to the end', async () => {
    const calls = api('en', 45);
    await renderApp(<JobList />);
    await fireEvent(await screen.findByText('Data Engineer'), 'onEndReached');
    await fireEvent(screen.getByTestId('job-list'), 'onEndReached');
    await waitFor(() => {
      expect(calls).toContainEqual(
        expect.objectContaining({
          operation: 'JobsPage',
          variables: expect.objectContaining({ pageSize: PAGE_SIZE * 2 }),
        }),
      );
    });
  });

  it('speaks your account’s language', async () => {
    api('de');
    await renderApp(<JobList />);
    expect(await screen.findByText('Fit 82 %')).toBeOnTheScreen();
    expect(screen.getByText(/^2 Stellen ·/)).toBeOnTheScreen();
    expect(screen.getByText('Berlin · Hybrid')).toBeOnTheScreen();
  });

  it('explains an empty list', async () => {
    fakeApi({
      Me: () => ({ data: { me: user } }),
      StartJobsVisit: () => ({ data: { startJobsVisit: null } }),
      JobsPage: () => ({ data: { jobsPage: { items: [], total: 0, page: 1, pageSize: 30 } } }),
    });
    await renderApp(<JobList />);
    expect(await screen.findByText(/No jobs yet\. Add jobs on the website/)).toBeOnTheScreen();
  });

  it('opens a job when you tap it and shows its tracker status', async () => {
    fakeApi({
      Me: () => ({ data: { me: user } }),
      StartJobsVisit: () => ({ data: { startJobsVisit: null } }),
      JobsPage: () => ({
        data: {
          jobsPage: {
            items: [{ ...jobs[0], applicationStatus: 'APPLIED' }],
            total: 1,
            page: 1,
            pageSize: 30,
          },
        },
      }),
    });
    await renderApp(<JobList />);
    expect(await screen.findByText('Applied')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: /Data Engineer/ }));
    expect(router.push).toHaveBeenCalledWith('/job/1');
  });

  it('asks for the status you pick in the menu', async () => {
    const calls = api();
    await renderApp(<JobList />);
    await screen.findByText('Data Engineer');
    await pickFromMenu('Show jobs', 'Bookmarked');
    await waitFor(() => {
      expect(calls).toContainEqual(
        expect.objectContaining({
          operation: 'JobsPage',
          variables: expect.objectContaining({ filter: { applicationStatuses: ['SAVED'] } }),
        }),
      );
    });
    await pickFromMenu('Show jobs', 'New');
    await waitFor(() => {
      expect(calls).toContainEqual(
        expect.objectContaining({
          variables: expect.objectContaining({
            filter: { createdAfter: '2026-11-05T00:00:00.000Z' },
          }),
        }),
      );
    });
    expect(screen.getByRole('button', { name: 'Show jobs: New' })).toBeOnTheScreen();
  });

  it('sorts and filters from the two buttons, with chips for the filters that are on', async () => {
    const calls = api();
    await renderApp(<JobList />);
    await screen.findByText('Data Engineer');
    await fireEvent.press(screen.getByRole('button', { name: 'Sort: Newest' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Best Fit' }));
    await waitFor(() => {
      expect(calls).toContainEqual(
        expect.objectContaining({
          operation: 'JobsPage',
          variables: expect.objectContaining({ sort: { field: 'FIT', direction: 'DESC' } }),
        }),
      );
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Filters' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Fit 70%+' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Remote' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => {
      expect(calls).toContainEqual(
        expect.objectContaining({
          operation: 'JobsPage',
          variables: expect.objectContaining({
            filter: expect.objectContaining({ minFit: 70, workplaces: ['REMOTE'] }) as object,
          }),
        }),
      );
    });
    expect(screen.getByRole('button', { name: 'Filters, 2 on' })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Remove filter Remote' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Filters, 1 on' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Hybrid' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Hybrid' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Clear all' }));
    expect(screen.getByRole('button', { name: 'Filters' })).toBeOnTheScreen();
  });

  it('shows "Showing: Any time" first, and picks the days the list shows', async () => {
    const calls = api();
    await renderApp(<JobList />);
    await screen.findByText('Data Engineer');
    await fireEvent.press(screen.getByRole('button', { name: 'Showing: Any time' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Last 7 days' }));
    await waitFor(() => {
      expect(calls).toContainEqual(
        expect.objectContaining({
          operation: 'JobsPage',
          variables: expect.objectContaining({
            filter: expect.objectContaining({ postedAfter: expect.any(String) }) as object,
          }),
        }),
      );
    });
    expect(screen.getByRole('button', { name: 'Showing: Last 7 days' })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Showing: Last 7 days' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Any time' }));
    expect(screen.getByRole('button', { name: 'Showing: Any time' })).toBeOnTheScreen();
  });

  it('shows the languages Find jobs picked as a chip, and Any language clears them', async () => {
    // What Find jobs does after a search with English and German ads.
    function PickedLanguages() {
      const dispatch = useAppDispatch();
      useEffect(() => {
        dispatch(setFilterValues({ key: 'languages', values: ['en', 'de'] }));
      }, [dispatch]);
      return null;
    }
    const calls = api();
    await renderApp(
      <>
        <PickedLanguages />
        <JobList />
      </>,
    );
    await screen.findByText('Data Engineer');
    const chip = await screen.findByRole('button', { name: 'Language: English, German' });
    await waitFor(() => {
      expect(calls).toContainEqual(
        expect.objectContaining({
          operation: 'JobsPage',
          variables: expect.objectContaining({
            filter: expect.objectContaining({ languages: ['en', 'de'] }) as object,
          }),
        }),
      );
    });
    // Untick one language, then Any language takes the chip away.
    await fireEvent.press(chip);
    await fireEvent.press(screen.getByRole('checkbox', { name: 'German' }));
    expect(screen.getByRole('button', { name: 'Language: English' })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Language: English' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Any language' }));
    expect(screen.queryByRole('button', { name: /^Language:/ })).toBeNull();
  });

  it('searches once you stop typing', async () => {
    const calls = api();
    await renderApp(<JobList />);
    await screen.findByText('Data Engineer');
    await fireEvent.changeText(screen.getByLabelText('Search title or company'), 'data');
    await waitFor(() => {
      expect(calls).toContainEqual(
        expect.objectContaining({
          operation: 'JobsPage',
          variables: expect.objectContaining({ filter: { search: 'data' } }),
        }),
      );
    });
  });

  it('turns typed titles into chips that search for any of them', async () => {
    const calls = api();
    await renderApp(<JobList />);
    await screen.findByText('Data Engineer');
    const box = screen.getByLabelText('Search title or company');
    await fireEvent.changeText(box, 'Data Engineer,');
    await fireEvent.changeText(box, 'BI Analyst');
    await fireEvent(box, 'submitEditing');
    expect(screen.getByRole('button', { name: 'Remove title Data Engineer' })).toBeOnTheScreen();
    await waitFor(() => {
      expect(calls).toContainEqual(
        expect.objectContaining({
          operation: 'JobsPage',
          variables: expect.objectContaining({ filter: { search: 'Data Engineer, BI Analyst' } }),
        }),
      );
    });
    // Similar titles add more chips; a chip's X takes it away.
    await fireEvent.press(screen.getByRole('button', { name: 'Add similar' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Remove title BI Analyst' }));
    expect(screen.queryByRole('button', { name: 'Remove title BI Analyst' })).toBeNull();
    await waitFor(() => {
      const last = calls.filter((call) => call.operation === 'JobsPage').pop();
      const search = (last?.variables['filter'] as { search: string }).search;
      expect(search.split(', ').length).toBeGreaterThan(1);
      expect(search).not.toContain('BI Analyst');
    });
  });

  it('says when nothing matches a filter', async () => {
    fakeApi({
      Me: () => ({ data: { me: user } }),
      StartJobsVisit: () => ({ data: { startJobsVisit: null } }),
      JobsPage: () => ({ data: { jobsPage: { items: [], total: 0, page: 1, pageSize: 30 } } }),
    });
    await renderApp(<JobList />);
    await screen.findByRole('button', { name: 'Show jobs: All' });
    await pickFromMenu('Show jobs', 'Hidden');
    expect(await screen.findByText('No jobs match this search or filter.')).toBeOnTheScreen();
  });

  it('bookmarks and hides a job (what a swipe does)', async () => {
    const calls = fakeApi({
      Me: () => ({ data: { me: user } }),
      StartJobsVisit: () => ({ data: { startJobsVisit: null } }),
      JobsPage: () => ({ data: { jobsPage: { items: jobs, total: 2, page: 1, pageSize: 30 } } }),
      UpdateJobStatus: (v) => ({
        data: { updateJobStatus: { id: v['id'], applicationStatus: v['status'] } },
      }),
      HideJob: () => ({ data: { hideJob: true } }),
    });
    await renderApp(<JobList />);
    const row = await screen.findByRole('button', { name: /Data Engineer/ });
    await fireEvent(row, 'accessibilityAction', { nativeEvent: { actionName: 'bookmark' } });
    await waitFor(() => {
      expect(calls).toContainEqual({
        operation: 'UpdateJobStatus',
        variables: { id: '1', status: 'SAVED' },
      });
    });
    await fireEvent(row, 'accessibilityAction', { nativeEvent: { actionName: 'hide' } });
    await waitFor(() => {
      expect(calls).toContainEqual({ operation: 'HideJob', variables: { id: '1' } });
    });
  });

  it('brings a hidden job back and offers no bookmark there', async () => {
    const calls = fakeApi({
      Me: () => ({ data: { me: user } }),
      StartJobsVisit: () => ({ data: { startJobsVisit: null } }),
      JobsPage: () => ({ data: { jobsPage: { items: jobs, total: 2, page: 1, pageSize: 30 } } }),
      UnhideJob: () => ({ data: { unhideJob: true } }),
    });
    await renderApp(<JobList />);
    await screen.findByRole('button', { name: 'Show jobs: All' });
    await pickFromMenu('Show jobs', 'Hidden');
    const row = await screen.findByRole('button', { name: /Data Engineer/ });
    expect(row.props.accessibilityActions).toEqual([{ name: 'hide', label: 'Bring back' }]);
    await fireEvent(row, 'accessibilityAction', { nativeEvent: { actionName: 'hide' } });
    await waitFor(() => {
      expect(calls).toContainEqual({ operation: 'UnhideJob', variables: { id: '1' } });
    });
  });

  it('says when a bookmark failed', async () => {
    fakeApi({
      Me: () => ({ data: { me: user } }),
      StartJobsVisit: () => ({ data: { startJobsVisit: null } }),
      JobsPage: () => ({ data: { jobsPage: { items: jobs, total: 2, page: 1, pageSize: 30 } } }),
      UpdateJobStatus: () => ({ errors: [{ message: 'Job 1 was not found.' }] }),
    });
    await renderApp(<JobList />);
    const row = await screen.findByRole('button', { name: /Data Engineer/ });
    await fireEvent(row, 'accessibilityAction', { nativeEvent: { actionName: 'bookmark' } });
    expect(await screen.findByRole('alert')).toHaveTextContent(/Job 1 was not found/);
  });
});
