import { screen } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { rememberGetItNow } from '@/lib/jobHunterButton';
import { AddFromPage } from './AddFromPage';
import { renderWithData } from './test/render';
import { api, requests, server } from './test/server';

const sent = {
  u: 'https://www.linkedin.com/jobs/view/1',
  t: 'Data Engineer | Zalando',
  x: 'Data Engineer\nZalando SE',
  j: ['{"@type":"JobPosting"}'],
};
const open = (hash: string) => {
  window.history.replaceState(null, '', `/add-from-page${hash}`);
  renderWithData(<AddFromPage />);
};

describe('the + Job Hunter window', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('sends the page once, with a recent "Get it now" job, and clears the address', async () => {
    rememberGetItNow('job-7');
    server.use(
      api.mutation('AddJobFromPage', ({ variables }) => {
        requests.push({ operation: 'AddJobFromPage', variables });
        return HttpResponse.json({
          data: {
            addJobFromPage: {
              jobId: 'job-7',
              title: 'Data Engineer',
              company: 'Zalando SE',
              outcome: 'COMPLETED',
              via: 'JOB_INFO',
              skipped: false,
            },
          },
        });
      }),
    );
    open(`#${encodeURIComponent(JSON.stringify(sent))}`);

    expect(await screen.findByText('Full ad added to Data Engineer · Zalando SE.')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Open it' })).toHaveAttribute(
      'href',
      '/jobs?job=job-7',
    );
    expect(requests.filter((r) => r.operation === 'AddJobFromPage')).toEqual([
      {
        operation: 'AddJobFromPage',
        variables: {
          input: {
            url: sent.u,
            title: sent.t,
            text: sent.x,
            jsonLd: sent.j,
            forJobId: 'job-7',
          },
        },
      },
    ]);
    expect(window.location.hash).toBe('');
    expect(localStorage.getItem('jobsearch.getItNow')).toBeNull();
  });

  it('shows how to set the button up when opened without a page', () => {
    open('');
    expect(screen.getByText('+ Job Hunter', { selector: 'a' })).toBeVisible();
    expect(requests.some((r) => r.operation === 'AddJobFromPage')).toBe(false);
  });

  it('offers adding by hand when the page has no job info', async () => {
    server.use(
      api.mutation('AddJobFromPage', () =>
        HttpResponse.json({ errors: [{ message: 'x', extensions: { apiCode: 'NO_JOB_INFO' } }] }),
      ),
    );
    open(`#${encodeURIComponent(JSON.stringify(sent))}`);
    expect(await screen.findByRole('link', { name: 'Add it by hand instead' })).toHaveAttribute(
      'href',
      '/jobs/add',
    );
  });
});
