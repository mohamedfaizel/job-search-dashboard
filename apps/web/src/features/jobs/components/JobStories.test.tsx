import type { JobInsights } from '@jobsearch/data';
import { createQueryClient, DataProvider, makeStore } from '@jobsearch/data';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse } from 'msw';
import { Intl } from '@/test/intl';
import { api, INSIGHTS, requests, server } from '../test/server';
import { JobStories } from './JobStories';

function renderStories() {
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({ queries: { retry: false }, mutations: { retry: false } });
  return render(
    <Intl locale="en">
      <DataProvider store={makeStore()} queryClient={queryClient}>
        <JobStories jobId="job-1" />
      </DataProvider>
    </Intl>,
  );
}

const WITH_STORIES: JobInsights = {
  ...INSIGHTS,
  jobId: 'job-1',
  stories: [{ id: 3, title: 'Faster nightly load', matches: ['airflow', 'sql'] }],
  storiesInLetter: true,
};

describe('Your stories for this job', () => {
  it('shows the best stories and turns them off for the cover letter', async () => {
    const user = userEvent.setup();
    let on = true;
    server.use(
      api.query('JobInsights', () =>
        HttpResponse.json({ data: { jobInsights: { ...WITH_STORIES, storiesInLetter: on } } }),
      ),
      api.mutation('SetJobStories', ({ variables }) => {
        requests.push({ operation: 'SetJobStories', variables });
        on = variables['on'] as boolean;
        return HttpResponse.json({
          data: { setJobStories: { ...WITH_STORIES, storiesInLetter: on } },
        });
      }),
    );
    renderStories();
    expect(await screen.findByText('Faster nightly load')).toBeInTheDocument();
    expect(screen.getByText('matches airflow, sql')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Story bank' })).toHaveAttribute(
      'href',
      '/profile?tab=stories',
    );
    const box = screen.getByRole('checkbox', { name: 'Use in cover letter' });
    expect(box).toBeChecked();
    await user.click(box);
    await waitFor(() => {
      expect(box).not.toBeChecked();
    });
    expect(requests.at(-1)).toEqual({
      operation: 'SetJobStories',
      variables: { jobId: 'job-1', on: false },
    });
  });

  it('says when the switch fails', async () => {
    const user = userEvent.setup();
    server.use(
      api.query('JobInsights', () => HttpResponse.json({ data: { jobInsights: WITH_STORIES } })),
      api.mutation('SetJobStories', () =>
        HttpResponse.json({
          errors: [
            {
              message: 'nope',
              extensions: { apiCode: 'JOB_NOT_FOUND', apiParams: { id: 'job-1' } },
            },
          ],
        }),
      ),
    );
    renderStories();
    await user.click(await screen.findByRole('checkbox', { name: 'Use in cover letter' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });

  it('shows nothing without a story that fits', async () => {
    renderStories();
    await waitFor(() => {
      expect(requests).toBeDefined();
    });
    expect(screen.queryByText('Your stories for this job')).toBeNull();
  });
});
