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
    expect(within(cards()).getByText('2 changes')).toBeInTheDocument();
    // The CV section is open at first; its ⌄ button says so.
    const toggle = within(cards()).getAllByRole('button', { expanded: true })[0]!;
    expect(tipOf(toggle)).toBe('Hide this section');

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
    const { cards } = renderCards();
    await screen.findByRole('group', { name: 'Apply for this job' });
    expect(await within(cards()).findByText('0 changes')).toBeInTheDocument();
    expect(screen.getByText(/already fits this job/)).toBeInTheDocument();
    expect(within(cards()).queryByText(/↑ from/)).toBeNull();
  });

  it('shows a choice that failed', async () => {
    const { user } = renderCards();
    await screen.findByRole('group', { name: 'Apply for this job' });
    const undo = await screen.findByRole('button', { name: 'Undo the change to line 4' });
    rewrite.error = 'REWRITE_MISSING';
    await user.click(undo);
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
    expect(await within(cards()).findByText(/No AI key: open this card/)).toBeInTheDocument();
    const section = screen.getByRole('region', { name: 'Rewrite my resume' });
    const copy = await within(section).findByRole('button', { name: /^Copy for Claude chat/ });
    await waitFor(() => {
      expect(copy).toBeEnabled();
    });
    await user.click(copy);
    expect(await navigator.clipboard.readText()).toBe('Rewrite my resume for this job.');
    expect(open).toHaveBeenCalledWith('https://claude.ai/new', '_blank', 'noopener');
    expect(requests.some((r) => r.operation === 'RewriteResume')).toBe(false);

    rewrite.error = 'REWRITE_REPLY_UNREADABLE';
    await user.type(within(section).getByRole('textbox', { name: "The chat's reply" }), 'nope');
    await user.click(within(section).getByRole('button', { name: 'Read the reply' }));
    expect(await within(section).findByText(/has no changes list/)).toBeInTheDocument();
    rewrite.error = null;
    await user.click(within(section).getByRole('button', { name: 'Read the reply' }));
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

  it('opens the question form from its card and answers and copies each question', async () => {
    const { user, cards } = renderCards();
    await screen.findByRole('group', { name: 'Apply for this job' });
    expect(
      await within(cards()).findByText(/saved · questions from the real form/),
    ).toBeInTheDocument();
    // A click on the card itself (not a button) opens its section, and closes the CV one.
    await user.click(within(cards()).getByText(/saved · questions from the real form/));
    const section = await screen.findByRole('region', { name: 'Questions from the real form' });
    expect(screen.queryByRole('region', { name: 'Rewrite my resume' })).toBeNull();
    const box = within(section).getByRole('textbox', { name: 'A question from the real form' });
    expect(box).toHaveFocus();
    await user.type(box, 'What is your notice period?');
    await user.click(within(section).getByRole('button', { name: 'Answer + copy' }));
    const list = await within(section).findByRole('list', { name: 'Your answers for this form' });
    expect(within(list).getByText('1 month')).toBeInTheDocument();
    expect(within(list).getByText('From your profile')).toBeInTheDocument();
    expect(await navigator.clipboard.readText()).toBe('1 month');
    await user.type(box, 'Why us?');
    await user.click(within(section).getByRole('button', { name: 'Answer + copy' }));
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
    await user.click(within(section).getByRole('button', { name: 'Answer + copy' }));
    expect(await within(section).findByText(/The AI sent no answer/)).toBeInTheDocument();
    // The card's own button opens the form too; clicking the card again closes it.
    await user.click(within(cards()).getByText(/saved · questions from the real form/));
    expect(screen.queryByRole('region', { name: 'Questions from the real form' })).toBeNull();
    await user.click(within(cards()).getByRole('button', { name: 'Answer a question' }));
    expect(
      screen.getByRole('region', { name: 'Questions from the real form' }),
    ).toBeInTheDocument();
  });

  it('Apply opens the posting, copies the Chrome prompt and shows the 3-step guide once', async () => {
    localStorage.removeItem('jobsearch.applyGuideSeen');
    const { user, started, cards } = renderCards();
    await screen.findByRole('group', { name: 'Apply for this job' });
    const steps = within(cards()).getByRole('list', { name: 'How to apply in 3 steps' });
    expect(within(steps).getByText('Open Claude extension')).toBeInTheDocument();
    expect(within(cards()).queryByRole('button', { name: /More/ })).toBeNull();
    const apply = await within(cards()).findByRole('link', { name: /^Apply$/ });
    expect(tipOf(apply)).toContain('copies the Claude in Chrome prompt');
    apply.addEventListener('click', (e) => {
      e.preventDefault();
    });
    await user.click(apply);
    expect(started).toEqual(['job-1']);
    await waitFor(async () => {
      expect(await navigator.clipboard.readText()).toContain('Never click Submit');
    });
    const guide = await screen.findByRole('region', { name: 'What to do next' });
    expect(within(guide).getByRole('status')).toHaveTextContent(/Prompt copied/);
    expect(within(guide).getByText(/never clicks Submit/)).toBeInTheDocument();
    await user.click(within(guide).getByRole('button', { name: 'Close this guide' }));
    expect(screen.queryByRole('region', { name: 'What to do next' })).toBeNull();
    // The second time: the short message only.
    await user.click(apply);
    const again = await screen.findByRole('region', { name: 'What to do next' });
    expect(within(again).queryByText(/never clicks Submit/)).toBeNull();
  });

  it('says when the browser blocked copying the prompt', async () => {
    const { user, cards } = renderCards();
    await screen.findByRole('group', { name: 'Apply for this job' });
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('blocked'));
    const apply = await within(cards()).findByRole('link', { name: /^Apply$/ });
    apply.addEventListener('click', (e) => {
      e.preventDefault();
    });
    await user.click(apply);
    expect(await screen.findByText(/blocked copying the prompt/)).toBeInTheDocument();
    vi.restoreAllMocks();
  });

  it('shows your new resume like the PDF and lets you write a line yourself', async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    const { user } = renderCards();
    await screen.findByRole('group', { name: 'Apply for this job' });
    const preview = await screen.findByRole('article', { name: 'Your new resume' });
    expect(within(preview).getByRole('heading', { name: /Jane Doe/ })).toBeInTheDocument();
    // A changed line is gold and jumps to its change on the right.
    await user.click(
      within(preview).getByRole('button', { name: '- Cut page load time by 40%.'.slice(2) }),
    );
    expect(screen.getByText('Changed lines (4)')).toBeInTheDocument();

    await user.click(within(preview).getByRole('button', { name: 'Change line 10 yourself' }));
    const box = within(preview).getByRole('textbox', { name: 'Change line 10 yourself' });
    expect(box).toHaveValue('React, TypeScript');
    await user.click(within(preview).getByRole('button', { name: 'Cancel' }));
    expect(within(preview).queryByRole('textbox')).toBeNull();

    await user.click(within(preview).getByRole('button', { name: 'Change line 8 yourself' }));
    const bullet = within(preview).getByRole('textbox', { name: 'Change line 8 yourself' });
    expect(bullet).toHaveValue('Maintained the admin tool.');
    rewrite.error = 'LINE_MISSING';
    await user.click(within(preview).getByRole('button', { name: 'Keep my wording' }));
    expect(await within(preview).findByRole('alert')).toHaveTextContent(/not in your resume/);
    rewrite.error = null;
    await user.clear(bullet);
    await user.type(bullet, 'Ran the admin tool.');
    await user.click(within(preview).getByRole('button', { name: 'Keep my wording' }));
    expect(requests).toContainEqual({
      operation: 'EditRewriteLine',
      variables: { jobId: 'job-1', line: 8, text: '- Ran the admin tool.' },
    });
    expect(
      await within(preview).findByRole('button', { name: 'Ran the admin tool.' }),
    ).toBeInTheDocument();
  });

  it('marks a line you wrote yourself in the changes list', async () => {
    rewrite.next = {
      ...REWRITE,
      changes: [{ ...REWRITE.changes[0]!, mine: true }],
    };
    renderCards();
    expect(await screen.findByText('edited by you')).toBeInTheDocument();
    expect(screen.getByText('Your own words · kept')).toBeInTheDocument();
  });

  it('opens the cover letter, changes a paragraph, copies it and writes it again', async () => {
    jobResume.current = { ...SAVED_RESUME, coverLetter: 'Dear team,\n\nI build fast apps.' };
    server.use(
      api.mutation('WriteCoverLetter', ({ variables }) => {
        requests.push({ operation: 'WriteCoverLetter', variables });
        return HttpResponse.json({ data: { writeCoverLetter: true } });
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
    const [toggle] = await within(cards()).findAllByRole('button', {
      name: 'Show this section below the cards',
    });
    await user.click(toggle!);
    const section = await screen.findByRole('region', { name: 'Cover letter' });
    const page = within(section).getByRole('article', { name: 'Your cover letter' });
    expect(within(page).getByText(/I build fast apps/)).toBeInTheDocument();

    await user.click(within(page).getByRole('button', { name: 'Change paragraph 2' }));
    const box = within(page).getByRole('textbox', { name: 'Paragraph 2' });
    await user.clear(box);
    await user.type(box, 'I build fast, tested apps.');
    await user.click(within(page).getByRole('button', { name: 'Keep my change' }));
    expect(requests).toContainEqual({
      operation: 'SaveCoverLetter',
      variables: { jobId: 'job-1', coverLetter: 'Dear team,\n\nI build fast, tested apps.' },
    });
    expect(await within(page).findByText(/tested apps/)).toBeInTheDocument();
    await user.click(within(page).getByRole('button', { name: 'Change paragraph 1' }));
    await user.click(within(page).getByRole('button', { name: 'Cancel' }));

    await user.click(within(section).getByRole('button', { name: /Copy text/ }));
    expect(await navigator.clipboard.readText()).toContain('tested apps');
    expect(await within(section).findByText('Copied')).toBeInTheDocument();
    await user.click(within(section).getByRole('button', { name: 'Download PDF' }));
    await waitFor(() => {
      expect(click).toHaveBeenCalled();
    });
    await user.click(within(section).getByRole('button', { name: 'Write it again' }));
    await waitFor(() => {
      expect(requests).toContainEqual({
        operation: 'WriteCoverLetter',
        variables: { jobId: 'job-1' },
      });
    });
    vi.restoreAllMocks();
  });

  it('writes a missing cover letter from its section, or says it needs a key', async () => {
    server.use(
      api.mutation('WriteCoverLetter', () =>
        HttpResponse.json({
          errors: [{ message: 'x', extensions: { apiCode: 'AI_KEY_MISSING' } }],
        }),
      ),
    );
    const { user, cards } = renderCards();
    await screen.findByRole('group', { name: 'Apply for this job' });
    await user.click(await within(cards()).findByText('Not yet. Written when you click.'));
    const section = await screen.findByRole('region', { name: 'Cover letter' });
    await user.click(within(section).getByRole('button', { name: 'Write it' }));
    expect(await within(section).findByRole('alert')).toHaveTextContent(/API keys/);
  });

  it('without a key, the cover letter section says a key is needed', async () => {
    me.keys = [];
    const { user, cards } = renderCards();
    await screen.findByRole('group', { name: 'Apply for this job' });
    await user.click(await within(cards()).findByText('Not yet. Written when you click.'));
    const section = await screen.findByRole('region', { name: 'Cover letter' });
    expect(within(section).getByText(/Needs your AI key/)).toBeInTheDocument();
    expect(within(section).queryByRole('button', { name: 'Write it' })).toBeNull();
  });

  it('says when a job has no posting link', async () => {
    const { cards } = renderCards(makeJob({ url: null }));
    await screen.findByRole('group', { name: 'Apply for this job' });
    expect(
      await within(cards()).findByText('This job has no link to its posting.'),
    ).toBeInTheDocument();
  });
});
