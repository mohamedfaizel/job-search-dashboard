import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse } from 'msw';
import { renderWithData } from '../test/render';
import { api, requests, server } from '../test/server';
import { AddJobForm } from './AddJobForm';

describe('AddJobForm', () => {
  it('shows what is missing instead of submitting', async () => {
    renderWithData(<AddJobForm />);
    await userEvent.click(screen.getByRole('button', { name: 'Save job' }));

    expect(await screen.findByText('Job title is required')).toBeInTheDocument();
    expect(screen.getByText('Company is required')).toBeInTheDocument();
    expect(screen.getByLabelText(/job title/i)).toHaveAttribute('aria-invalid', 'true');
    expect(requests).toHaveLength(0);
  });

  it('saves a job and clears the form', async () => {
    renderWithData(<AddJobForm />);
    await userEvent.type(screen.getByLabelText(/job title/i), 'Frontend Engineer');
    await userEvent.type(screen.getByLabelText(/company/i), 'Acme');
    await userEvent.type(screen.getByLabelText('Skills'), 'react, typescript');
    await userEvent.selectOptions(screen.getByLabelText('Workplace'), 'Remote');
    await userEvent.click(screen.getByRole('button', { name: 'Save job' }));

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Saved “Frontend Engineer at Acme”',
    );
    expect(requests[0]).toEqual({
      operation: 'CreateJob',
      variables: {
        input: {
          title: 'Frontend Engineer',
          companyName: 'Acme',
          applicationStatus: 'SAVED',
          skills: ['react', 'typescript'],
          workplace: 'REMOTE',
        },
      },
    });
    expect(screen.getByLabelText(/job title/i)).toHaveValue('');
  });

  it('shows the server error', async () => {
    server.use(
      api.mutation('CreateJob', () =>
        HttpResponse.json({
          errors: [{ message: 'salaryMinUsd cannot be greater than salaryMaxUsd' }],
        }),
      ),
    );
    renderWithData(<AddJobForm />);
    await userEvent.type(screen.getByLabelText(/job title/i), 'Dev');
    await userEvent.type(screen.getByLabelText(/company/i), 'Acme');
    await userEvent.click(screen.getByRole('button', { name: 'Save job' }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Could not save the job: salaryMinUsd');
    });
  });

  it('warns before adding a job that is already listed, and adds it when asked', async () => {
    let calls = 0;
    server.use(
      api.mutation('CreateJob', ({ variables }) => {
        calls += 1;
        if (!(variables as { input: { allowDuplicate?: boolean } }).input.allowDuplicate) {
          return HttpResponse.json({
            errors: [
              {
                message: 'already listed',
                extensions: {
                  apiCode: 'JOB_ALREADY_LISTED',
                  apiParams: {
                    id: 'job-7',
                    title: 'Dev',
                    company: 'Acme',
                    addedAt: new Date().toISOString(),
                  },
                },
              },
            ],
          });
        }
        return HttpResponse.json({
          data: { createJob: { id: 'job-8', title: 'Dev', company: { name: 'Acme' } } },
        });
      }),
    );
    renderWithData(<AddJobForm />);
    await userEvent.type(screen.getByLabelText(/job title/i), 'Dev');
    await userEvent.type(screen.getByLabelText(/company/i), 'Acme');
    await userEvent.click(screen.getByRole('button', { name: 'Save job' }));

    const warning = await screen.findByRole('alert');
    expect(warning).toHaveTextContent('This job is already in your list');
    expect(warning).toHaveTextContent('Dev at Acme, added today.');
    expect(screen.getByRole('link', { name: 'Open it' })).toHaveAttribute(
      'href',
      expect.stringContaining('job-7'),
    );

    await userEvent.click(screen.getByRole('button', { name: 'Add it anyway' }));
    await waitFor(() => {
      expect(calls).toBe(2);
    });
  });

  it('shows its errors in German when you pick Deutsch', async () => {
    renderWithData(<AddJobForm />, 'de');
    await userEvent.click(screen.getByRole('button', { name: 'Job speichern' }));

    expect(await screen.findByText('Jobtitel ist Pflicht')).toBeInTheDocument();
    expect(screen.getByText('Firma ist Pflicht')).toBeInTheDocument();
    expect(requests).toHaveLength(0);
  });

  describe('Auto-add from a link', () => {
    const draft = {
      title: 'Data Engineer',
      companyName: 'Example GmbH',
      url: 'https://careers.example.com/job/1',
      city: 'München',
      countryCode: 'DE',
      workplace: 'HYBRID',
      description: 'Build pipelines.',
      via: 'JOB_INFO',
    };
    const readPage = () =>
      api.mutation('ReadJobPage', ({ variables }) => {
        requests.push({ operation: 'ReadJobPage', variables });
        return HttpResponse.json({ data: { readJobPage: draft } });
      });

    beforeEach(() => {
      localStorage.clear();
    });

    it('reads the page, saves the job by itself and offers Undo', async () => {
      server.use(
        readPage(),
        api.mutation('UndoAddJob', ({ variables }) => {
          requests.push({ operation: 'UndoAddJob', variables });
          return HttpResponse.json({ data: { undoAddJob: true } });
        }),
      );
      renderWithData(<AddJobForm />);
      await userEvent.type(
        screen.getByRole('textbox', { name: 'Auto-add from a link' }),
        'https://careers.example.com/job/1',
      );
      await userEvent.click(screen.getByRole('button', { name: 'Auto-add' }));

      expect(await screen.findByRole('status')).toHaveTextContent(
        'Saved “Data Engineer at Example GmbH”, read from the job info built into the page.',
      );
      expect(requests.find((r) => r.operation === 'CreateJob')?.variables).toEqual({
        input: {
          title: 'Data Engineer',
          companyName: 'Example GmbH',
          url: 'https://careers.example.com/job/1',
          city: 'München',
          countryCode: 'DE',
          workplace: 'HYBRID',
          description: 'Build pipelines.',
          applicationStatus: 'SAVED',
        },
      });

      await userEvent.click(screen.getByRole('button', { name: /^Undo/ }));
      await waitFor(() => {
        expect(requests.at(-1)).toEqual({ operation: 'UndoAddJob', variables: { id: 'new-job' } });
      });
    });

    it('only fills the form when Save by itself is off', async () => {
      server.use(readPage());
      renderWithData(<AddJobForm />);
      await userEvent.click(screen.getByRole('checkbox', { name: 'Save by itself' }));
      await userEvent.type(
        screen.getByRole('textbox', { name: 'Auto-add from a link' }),
        'https://x.example/1{Enter}',
      );

      await waitFor(() => {
        expect(screen.getByLabelText(/job title/i)).toHaveValue('Data Engineer');
      });
      expect(screen.getByLabelText(/job title/i)).toHaveClass('bg-brand-50');
      expect(requests.some((r) => r.operation === 'CreateJob')).toBe(false);
      expect(localStorage.getItem('jobsearch.autoAdd.saveSelf')).toBe('off');
    });

    it('waits for you when the free reading found no company, and says the key failed', async () => {
      server.use(
        api.mutation('ReadJobPage', () =>
          HttpResponse.json({
            data: {
              readJobPage: {
                ...draft,
                companyName: '',
                via: 'PAGE',
                aiProblem: 'The key was refused (401).',
              },
            },
          }),
        ),
      );
      renderWithData(<AddJobForm />);
      await userEvent.type(
        screen.getByRole('textbox', { name: 'Auto-add from a link' }),
        'https://x.example/1{Enter}',
      );

      expect(
        await screen.findByText(/Your AI key didn’t work, so the app read the page without AI/),
      ).toBeVisible();
      expect(screen.getByRole('link', { name: 'Check key in Settings' })).toHaveAttribute(
        'href',
        '/settings?tab=keys',
      );
      expect(screen.getByText(/the company wasn’t found on this page/)).toBeVisible();
      expect(screen.getByLabelText(/company/i, { selector: 'input' })).toHaveClass('border-dashed');
      expect(screen.getByLabelText(/job title/i)).toHaveValue('Data Engineer');
      expect(requests.some((r) => r.operation === 'CreateJob')).toBe(false);
    });

    it('says why a page cannot be read', async () => {
      server.use(
        api.mutation('ReadJobPage', () =>
          HttpResponse.json({
            errors: [{ message: 'blocked', extensions: { apiCode: 'BLOCKED_SITE' } }],
          }),
        ),
      );
      renderWithData(<AddJobForm />);
      await userEvent.type(
        screen.getByRole('textbox', { name: 'Auto-add from a link' }),
        'https://www.linkedin.com/jobs/view/1',
      );
      await userEvent.click(screen.getByRole('button', { name: 'Auto-add' }));

      expect(await screen.findByRole('alert')).toHaveTextContent(
        "This job site doesn't allow apps to read its pages.",
      );
      expect(
        screen.getByRole('button', { name: 'Copy prompt for Claude in Chrome' }),
      ).toBeVisible();
    });
  });

  it('gives an email job its full ad when opened for it', async () => {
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
              via: 'TEXT',
              skipped: false,
            },
          },
        });
      }),
    );
    renderWithData(<AddJobForm forJobId="job-7" />);
    expect(screen.getByRole('note')).toHaveTextContent('Save adds the full ad to that job');
    expect(screen.queryByRole('textbox', { name: 'Auto-add from a link' })).toBeNull();
    await userEvent.type(screen.getByLabelText(/job title/i), 'Data Engineer');
    await userEvent.type(screen.getByLabelText(/company/i, { selector: 'input' }), 'Zalando SE');
    await userEvent.type(screen.getByLabelText(/link to the posting/i), 'https://x.example/1');
    await userEvent.click(screen.getByRole('button', { name: 'Save job' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Data Engineer · Zalando SE');
    expect(requests.find((r) => r.operation === 'AddJobFromPage')?.variables).toEqual({
      input: {
        url: 'https://x.example/1',
        title: 'Data Engineer',
        text: 'Data Engineer\nZalando SE',
        jsonLd: [],
        forJobId: 'job-7',
      },
    });
    expect(requests.some((r) => r.operation === 'CreateJob')).toBe(false);
  });
});
