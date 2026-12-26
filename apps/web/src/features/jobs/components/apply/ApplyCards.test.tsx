import type { ApplicationStatus, Job } from '@jobsearch/data';
import { createQueryClient, DataProvider, makeStore } from '@jobsearch/data';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse } from 'msw';
import { Intl } from '@/test/intl';
import { tipOf } from '../../../../test/tips';
import { makeJob } from '../../test/fixtures';
import {
  api,
  INSIGHTS,
  jobResume,
  me,
  REWRITE,
  requests,
  rewrite,
  SAVED_RESUME,
  server,
} from '../../test/server';
import { ApplyKitPanel } from '../ApplyKitPanel';

function renderCards(job: Job = makeJob()) {
  const status: ApplicationStatus[] = [];
  const started: string[] = [];
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({ queries: { retry: false } });
  const open = vi.spyOn(window, 'open').mockReturnValue(null);
  const user = userEvent.setup();
  render(
    <Intl ai="Claude">
      <DataProvider store={makeStore()} queryClient={queryClient}>
        <ApplyKitPanel
          job={job}
          asking={false}
          onStatusChange={(s) => status.push(s)}
          onApplyStarted={(j) => started.push(j.id)}
          onAnswered={() => undefined}
        />
      </DataProvider>
    </Intl>,
  );
  const cards = () => screen.getByRole('group', { name: 'Apply for this job' });
  return { user, status, started, open, cards };
}

describe('Apply tab cards', () => {
  it('rewrites your resume by itself, shows the score, and lets you keep or undo each line', async () => {
    const { user, cards } = renderCards();
    await screen.findByRole('group', { name: 'Apply for this job' });
    expect(await screen.findByLabelText('Kit score 89%')).toBeInTheDocument();
    expect(requests.filter((r) => r.operation === 'RewriteResume')).toHaveLength(1);
    expect(within(cards()).getByText('↑ from 71%')).toBeInTheDocument();
    const open = within(cards()).getByRole('button', { name: '2 changes' });
    expect(tipOf(open)).toContain('✓ keeps it');
    await user.click(open);

    const review = screen.getByRole('region', { name: 'Rewrite my resume: review' });
    expect(within(review).getByText('Kit score 71% → 89%')).toBeInTheDocument();
    expect(within(review).getByText('1 stopped by the fact check')).toBeInTheDocument();
    expect(within(review).getByText(/Kubernetes" is not in your resume/)).toBeInTheDocument();
    expect(within(review).getByText('12 lines unchanged')).toBeInTheDocument();
    // The ad's words are gold.
    expect(within(review).getByText('GraphQL', { selector: 'mark' })).toBeInTheDocument();
    expect(within(review).getByText('Moved up: “Cut page load time by 40%.”')).toBeInTheDocument();

    await user.click(within(review).getByRole('button', { name: 'Undo the change to line 4' }));
    await waitFor(() => {
      expect(
        within(review).getByRole('button', { name: 'Undo the change to line 4' }),
      ).toHaveAttribute('aria-pressed', 'true');
    });
    expect(requests).toContainEqual({
      operation: 'ChooseRewrite',
      variables: { jobId: 'job-1', keep: false, line: 4 },
    });
    await user.click(within(review).getByRole('button', { name: 'Keep the change to line 8' }));
    await user.click(within(review).getByRole('button', { name: /^Keep all ticked/ }));
    await waitFor(() => {
      expect(within(review).getByRole('button', { name: 'Keep all ticked (3)' })).toBeEnabled();
    });
    await user.click(within(review).getByRole('button', { name: 'Undo all' }));
    expect(requests).toContainEqual({
      operation: 'ChooseRewrite',
      variables: { jobId: 'job-1', keep: false, line: null },
    });
  });

  it('says when a choice could not be saved, and when nothing needed a change', async () => {
    rewrite.next = { ...REWRITE, changes: [], scoreAfter: 71 };
    const { user, cards } = renderCards();
    await screen.findByRole('group', { name: 'Apply for this job' });
    await user.click(await within(cards()).findByRole('button', { name: '0 changes' }));
    expect(screen.getByText(/already fits this job/)).toBeInTheDocument();
    expect(within(cards()).queryByText(/↑ from/)).toBeNull();
  });

  it('shows a choice that failed', async () => {
    const { user, cards } = renderCards();
    await screen.findByRole('group', { name: 'Apply for this job' });
    await user.click(await within(cards()).findByRole('button', { name: '2 changes' }));
    rewrite.error = 'REWRITE_MISSING';
    await user.click(screen.getByRole('button', { name: 'Undo the change to line 4' }));
    expect(await screen.findByText(/Could not save your choice/)).toHaveTextContent(
      'Rewrite this resume first.',
    );
  });

  it('says why the rewrite failed, and tries again', async () => {
    rewrite.error = 'MASTER_RESUME_FIRST';
    const { user, cards } = renderCards();
    await screen.findByRole('group', { name: 'Apply for this job' });
    expect(await within(cards()).findByRole('alert')).toBeInTheDocument();
    rewrite.error = null;
    await user.click(within(cards()).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByLabelText('Kit score 89%')).toBeInTheDocument();
  });

  it('without an AI key, copies the prompt for your chat and reads its reply', async () => {
    me.keys = [];
    const { user, open, cards } = renderCards();
    await screen.findByRole('group', { name: 'Apply for this job' });
    const copy = await within(cards()).findByRole('button', { name: /^Copy for Claude chat/ });
    await waitFor(() => {
      expect(copy).toBeEnabled();
    });
    await user.click(copy);
    expect(await navigator.clipboard.readText()).toBe('Rewrite my resume for this job.');
    expect(open).toHaveBeenCalledWith('https://claude.ai/new', '_blank', 'noopener');
    expect(requests.some((r) => r.operation === 'RewriteResume')).toBe(false);

    rewrite.error = 'REWRITE_REPLY_UNREADABLE';
    await user.type(within(cards()).getByRole('textbox', { name: "The chat's reply" }), 'nope');
    await user.click(within(cards()).getByRole('button', { name: 'Read the reply' }));
    expect(await within(cards()).findByText(/has no changes list/)).toBeInTheDocument();
    rewrite.error = null;
    await user.click(within(cards()).getByRole('button', { name: 'Read the reply' }));
    expect(requests).toContainEqual({
      operation: 'SaveRewriteReply',
      variables: { jobId: 'job-1', text: 'nope' },
    });
  });

  it('asks for a master resume first', async () => {
    server.use(
      api.query('JobInsights', () =>
        HttpResponse.json({
          data: {
            jobInsights: {
              ...INSIGHTS,
              hasResume: false,
            },
          },
        }),
      ),
    );
    const { cards } = renderCards();
    await screen.findByRole('group', { name: 'Apply for this job' });
    expect(await within(cards()).findByText(/Add your master resume first/)).toBeInTheDocument();
  });

  it('writes the cover letter on click, then downloads it, and says why it failed', async () => {
    let fail = true;
    server.use(
      api.mutation('WriteCoverLetter', ({ variables }) => {
        requests.push({ operation: 'WriteCoverLetter', variables });
        return fail
          ? HttpResponse.json({
              errors: [{ message: 'x', extensions: { apiCode: 'AI_KEY_MISSING' } }],
            })
          : HttpResponse.json({ data: { writeCoverLetter: true } });
      }),
    );
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    const realFetch = globalThis.fetch;
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) =>
      (input instanceof Request ? input.url : input.toString()).includes('/job-resume/')
        ? Promise.resolve(new Response('%PDF'))
        : realFetch(input, init),
    );
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    const { user, cards } = renderCards();
    await screen.findByRole('group', { name: 'Apply for this job' });
    const write = await within(cards()).findByRole('button', { name: /Write \+ download/ });
    expect(tipOf(write)).toContain('with your AI key');
    await user.click(write);
    expect(await within(cards()).findByText(/Settings › API keys first/)).toBeInTheDocument();
    fail = false;
    await user.click(write);
    await waitFor(() => {
      expect(click).toHaveBeenCalledTimes(1);
    });
    vi.restoreAllMocks();
  });

  it('downloads a cover letter the job already has', async () => {
    jobResume.current = {
      ...SAVED_RESUME,
      coverLetter: 'Dear team',
    };
    const { cards } = renderCards();
    await screen.findByRole('group', { name: 'Apply for this job' });
    expect(await within(cards()).findByText('Ready for this job')).toBeInTheDocument();
    expect(within(cards()).getByRole('button', { name: /^Download$/ })).toBeEnabled();
    expect(within(cards()).getByRole('button', { name: /Download CV/ })).toBeEnabled();
  });

  it('answers a question from the real form and copies it', async () => {
    const { user, cards } = renderCards();
    await screen.findByRole('group', { name: 'Apply for this job' });
    const box = await within(cards()).findByRole('textbox', {
      name: 'A question from the real form',
    });
    await user.type(box, 'What is your notice period?');
    await user.click(within(cards()).getByRole('button', { name: 'Answer + copy' }));
    const list = await within(cards()).findByRole('list', { name: 'Your answers for this form' });
    expect(within(list).getByText('1 month')).toBeInTheDocument();
    expect(within(list).getByText('From your profile')).toBeInTheDocument();
    expect(await navigator.clipboard.readText()).toBe('1 month');
    await user.type(box, 'Why us?');
    await user.click(within(cards()).getByRole('button', { name: 'Answer + copy' }));
    expect(await within(list).findByText('Written by your AI, saved')).toBeInTheDocument();
    await waitFor(async () => {
      expect(await navigator.clipboard.readText()).toBe('I like your product.');
    });
    const notice = within(list).getByText('1 month').closest('li')!;
    await user.click(within(notice).getByRole('button', { name: /Cop/ }));
    await waitFor(async () => {
      expect(await navigator.clipboard.readText()).toBe('1 month');
    });

    rewrite.error = 'ANSWER_EMPTY';
    await user.type(box, 'x');
    await user.click(within(cards()).getByRole('button', { name: 'Answer + copy' }));
    expect(await within(cards()).findByText(/The AI sent no answer/)).toBeInTheDocument();
  });

  it('opens the posting, and the ⋯ menu copies the Chrome prompt and marks Applied', async () => {
    const { user, status, started, cards } = renderCards();
    await screen.findByRole('group', { name: 'Apply for this job' });
    const posting = await within(cards()).findByRole('link', { name: /Open posting/ });
    posting.addEventListener('click', (e) => {
      e.preventDefault();
    });
    await user.click(posting);
    expect(started).toEqual(['job-1']);
    await user.click(within(cards()).getByRole('button', { name: /More/ }));
    await user.click(
      within(cards()).getByRole('button', { name: 'Copy prompt for Claude in Chrome' }),
    );
    expect(await navigator.clipboard.readText()).toContain('Never click Submit');
    expect(within(cards()).getByRole('status')).toHaveTextContent(/never submits it/);
    await user.click(within(cards()).getByRole('button', { name: 'Mark as applied' }));
    expect(status).toEqual(['APPLIED']);
  });

  it('says when a job has no posting link', async () => {
    const { cards } = renderCards(makeJob({ url: null }));
    await screen.findByRole('group', { name: 'Apply for this job' });
    expect(
      await within(cards()).findByText('This job has no link to its posting.'),
    ).toBeInTheDocument();
  });
});
