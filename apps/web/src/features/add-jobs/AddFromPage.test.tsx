import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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

  it('saves a page read without AI, says the key failed, and offers Undo', async () => {
    server.use(
      api.mutation('AddJobFromPage', () =>
        HttpResponse.json({
          data: {
            addJobFromPage: {
              jobId: 'job-9',
              title: 'Frontend Developer',
              company: 'Nordlicht',
              outcome: 'ADDED',
              via: 'PAGE',
              skipped: false,
              aiProblem: 'The key was refused (401).',
              draft: null,
            },
          },
        }),
      ),
      api.mutation('UndoAddJob', ({ variables }) => {
        requests.push({ operation: 'UndoAddJob', variables });
        return HttpResponse.json({ data: { undoAddJob: true } });
      }),
    );
    open(`#${encodeURIComponent(JSON.stringify(sent))}`);
    expect(
      await screen.findByText('Added Frontend Developer · Nordlicht to your jobs.'),
    ).toBeVisible();
    expect(screen.getByText('Read from the page itself (free, no AI).')).toBeVisible();
    expect(screen.getByText(/Your AI key didn’t work/)).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(
      await screen.findByText('Frontend Developer · Nordlicht is off your list again.'),
    ).toBeVisible();
    expect(requests.at(-1)).toEqual({ operation: 'UndoAddJob', variables: { id: 'job-9' } });
  });

  it('asks for the missing company in a small form, then saves', async () => {
    server.use(
      api.mutation('AddJobFromPage', () =>
        HttpResponse.json({
          data: {
            addJobFromPage: {
              jobId: null,
              title: 'Data Analyst',
              company: '',
              outcome: 'NEEDS_CHECK',
              via: 'PAGE',
              skipped: false,
              aiProblem: null,
              draft: {
                title: 'Data Analyst',
                companyName: '',
                url: 'https://www.stepstone.de/1',
                city: 'Berlin',
                countryCode: null,
                workplace: 'HYBRID',
                description: 'Ihre Aufgaben',
                via: 'PAGE',
              },
            },
          },
        }),
      ),
    );
    open(`#${encodeURIComponent(JSON.stringify(sent))}`);
    expect(await screen.findByText(/the company wasn’t found on this page/)).toBeVisible();
    const company = screen.getByPlaceholderText('Type the company');
    expect(company).toHaveClass('border-dashed');
    expect(screen.getByDisplayValue('Data Analyst')).toHaveClass('bg-brand-50');
    await userEvent.click(screen.getByRole('button', { name: 'Save job' }));
    expect(company).toHaveAttribute('aria-invalid', 'true');
    expect(requests.some((r) => r.operation === 'CreateJob')).toBe(false);
    await userEvent.type(company, 'Hafenblick');
    await userEvent.click(screen.getByRole('button', { name: 'Save job' }));
    expect(await screen.findByText(/^Saved “/)).toBeVisible();
    expect(requests.find((r) => r.operation === 'CreateJob')?.variables).toEqual({
      input: {
        title: 'Data Analyst',
        companyName: 'Hafenblick',
        url: 'https://www.stepstone.de/1',
        city: 'Berlin',
        workplace: 'HYBRID',
        description: 'Ihre Aufgaben',
      },
    });
  });

  it('offers adding by hand when reading fails', async () => {
    server.use(
      api.mutation('AddJobFromPage', () =>
        HttpResponse.json({ errors: [{ message: 'x', extensions: { apiCode: 'NO_JOB_FOUND' } }] }),
      ),
    );
    open(`#${encodeURIComponent(JSON.stringify(sent))}`);
    expect(await screen.findByRole('link', { name: 'Add it by hand instead' })).toHaveAttribute(
      'href',
      '/jobs/add',
    );
  });
});
