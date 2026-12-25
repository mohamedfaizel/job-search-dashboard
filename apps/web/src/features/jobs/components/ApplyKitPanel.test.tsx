import type { ApplicationStatus, Job } from '@jobsearch/data';
import {
  applyKitUrl,
  createQueryClient,
  DataProvider,
  jobResumeUrl,
  makeStore,
} from '@jobsearch/data';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse } from 'msw';
import { Intl } from '@/test/intl';
import { makeJob } from '../test/fixtures';
import {
  api,
  downloads,
  INSIGHTS,
  jobResume,
  me,
  PROFILE,
  requests,
  SAVED_RESUME,
  server,
} from '../test/server';
import { ApplyKitPanel, chromePrompt } from './ApplyKitPanel';

function renderKit(job: Job = makeJob(), asking = false, ai = 'Claude') {
  const calls: { status: ApplicationStatus[]; started: string[]; answered: string[] } = {
    status: [],
    started: [],
    answered: [],
  };
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({ queries: { retry: false } });
  const open = vi.spyOn(window, 'open').mockReturnValue(null);
  const user = userEvent.setup();
  render(
    <Intl ai={ai}>
      <DataProvider store={makeStore()} queryClient={queryClient}>
        <ApplyKitPanel
          job={job}
          asking={asking}
          onStatusChange={(status) => calls.status.push(status)}
          onApplyStarted={(j) => calls.started.push(j.id)}
          onAnswered={(j) => calls.answered.push(j.id)}
        />
      </DataProvider>
    </Intl>,
  );
  return { user, calls, open };
}

const currentStep = () =>
  within(screen.getByRole('list', { name: 'Apply steps' })).getByRole('button', {
    current: 'step',
  });

describe('ApplyKitPanel', () => {
  it('step 1 copies the prompt, opens Claude and moves on to step 2', async () => {
    const { user, open } = renderKit();

    expect(await screen.findByRole('list', { name: 'What the prompt uses' })).toHaveTextContent(
      'Master resume',
    );
    expect(currentStep()).toHaveTextContent('Write with Claude');
    await user.click(screen.getByRole('button', { name: 'Copy prompt and open Claude' }));

    expect(await navigator.clipboard.readText()).toBe(INSIGHTS.prompt);
    expect(open).toHaveBeenCalledWith('https://claude.ai/new', '_blank', 'noopener');
    expect(currentStep()).toHaveTextContent('Save the reply');
    expect(screen.getByText(/Prompt copied/)).toBeInTheDocument();
  });

  it('step 2 links to the resume builder for this job', async () => {
    const { user } = renderKit();
    await user.click(await screen.findByRole('button', { name: 'Copy prompt and open Claude' }));
    expect(
      screen.getByRole('link', { name: /edit a copy of your master resume for this job/ }),
    ).toHaveAttribute('href', '/resume?job=job-1&tab=match');
  });

  it('opens ChatGPT instead when you picked OpenAI in Settings', async () => {
    me.aiProvider = 'OPENAI';
    const { user, open } = renderKit(makeJob(), false, 'ChatGPT');

    await user.click(await screen.findByRole('button', { name: 'Copy prompt and open ChatGPT' }));

    expect(open).toHaveBeenCalledWith('https://chatgpt.com/', '_blank', 'noopener');
    expect(currentStep()).toHaveTextContent('Save the reply');
  });

  it('copies a prompt too long for the Gemini chat in parts, one per click', async () => {
    me.aiProvider = 'GEMINI';
    const before = INSIGHTS.prompt;
    INSIGHTS.prompt = Array.from({ length: 50 }, (_, i) => `Rule ${String(i)} `.repeat(60)).join(
      '\n\n',
    );
    try {
      const { user, open } = renderKit(makeJob(), false, 'Gemini');
      const first = await screen.findByRole('button', { name: /^Copy part 1 of 3/ });
      expect(screen.getByText(/this prompt comes in 3 parts/)).toBeInTheDocument();
      await user.click(first);
      expect(await navigator.clipboard.readText()).toMatch(/^Part 1 of 3 of my request/);
      expect(open).toHaveBeenCalledWith('https://gemini.google.com/app', '_blank', 'noopener');
      // Still step 1 until the last part is copied; the chat opens only once.
      expect(currentStep()).toHaveTextContent('Write with Gemini');
      await user.click(screen.getByRole('button', { name: /^Copy part 2 of 3/ }));
      await user.click(screen.getByRole('button', { name: /^Copy part 3 of 3/ }));
      expect(await navigator.clipboard.readText()).toMatch(/^Part 3 of 3, the last part/);
      expect(open).toHaveBeenCalledTimes(1);
      expect(currentStep()).toHaveTextContent('Save the reply');
      // Copy again goes back to step 1 to copy the parts again.
      await user.click(screen.getByRole('button', { name: /Copy again/ }));
      expect(currentStep()).toHaveTextContent('Write with Gemini');
    } finally {
      INSIGHTS.prompt = before;
    }
  });

  it('step 1 no longer repeats the keywords: they are ticked on the Fit tab', async () => {
    renderKit();
    await screen.findByRole('list', { name: 'What the prompt uses' });
    expect(screen.queryByRole('region', { name: 'Keywords the job wants' })).toBeNull();
  });

  it('step 1 shows the languages line as a badge you click to edit for this job', async () => {
    const { user } = renderKit();
    const badge = await screen.findByRole('button', { name: /Languages: German A2, English C1/ });

    await user.click(badge);
    const box = screen.getByRole('textbox', { name: 'Languages on this resume' });
    expect(box).toHaveValue('German A2, English C1');
    await user.clear(box);
    await user.type(box, 'German A2, English C2{Enter}');
    expect(requests).toContainEqual({
      operation: 'SetJobLanguages',
      variables: { jobId: 'job-1', languages: 'German A2, English C2' },
    });
    expect(
      await screen.findByRole('button', { name: /Languages: German A2, English C2/ }),
    ).toBeInTheDocument();

    // Reset goes back to the profile's line; Escape throws a draft away.
    await user.click(screen.getByRole('button', { name: 'Reset' }));
    expect(requests).toContainEqual({
      operation: 'SetJobLanguages',
      variables: { jobId: 'job-1', languages: '' },
    });
    await user.click(
      await screen.findByRole('button', { name: /Languages: German A2, English C1/ }),
    );
    await user.type(screen.getByRole('textbox', { name: 'Languages on this resume' }), 'x{Escape}');
    expect(screen.queryByRole('textbox', { name: 'Languages on this resume' })).toBeNull();
    expect(requests.filter((r) => r.operation === 'SetJobLanguages')).toHaveLength(2);
  });

  it('says the resume is written in German, with your real German level', async () => {
    renderKit();

    const used = await screen.findByRole('list', { name: 'What the prompt uses' });
    expect(used).toHaveTextContent('Written in German (B2 required)');
    expect(used).toHaveTextContent('Languages: German A2, English C1');
  });

  it('step 2 saves Claude’s reply straight from the clipboard', async () => {
    const { user } = renderKit();
    await user.click(await screen.findByRole('button', { name: /Save the reply/ }));

    await navigator.clipboard.writeText('=== RESUME ===\nGraphQL');
    await user.click(screen.getByRole('button', { name: 'Paste reply and save' }));

    await waitFor(() => {
      expect(requests).toContainEqual({
        operation: 'SaveJobResumeText',
        variables: { jobId: 'job-1', text: '=== RESUME ===\nGraphQL' },
      });
    });
    // Saved: on to step 3, with the score before and after and the PDFs.
    const saved = await screen.findByRole('region', { name: 'Your resume for this job' });
    expect(currentStep()).toHaveTextContent('Fill the form');
    expect(within(saved).getByLabelText('Score before and after')).toHaveTextContent('was 50%');
    // Saving only saves and scores: you check and download the PDF here in step 3.
    expect(downloads).toEqual([]);
    // In your template (Modern); another one can be picked for this download.
    await waitFor(() => {
      expect(within(saved).getByRole('link', { name: 'Download PDF' })).toHaveAttribute(
        'href',
        `${jobResumeUrl('job-1')}/resume.pdf?template=modern`,
      );
    });
    await user.selectOptions(
      within(saved).getByRole('combobox', { name: 'Resume template' }),
      'compact',
    );
    expect(within(saved).getByRole('link', { name: 'Download PDF' })).toHaveAttribute(
      'href',
      `${jobResumeUrl('job-1')}/resume.pdf?template=compact`,
    );
    // Your own Word resume is a template too, and the resume downloads as Word to edit.
    expect(within(saved).getByRole('option', { name: 'My own Word file' })).toBeInTheDocument();
    expect(within(saved).getByRole('link', { name: 'Word' })).toHaveAttribute(
      'href',
      `${jobResumeUrl('job-1')}/resume.docx`,
    );
  });

  it('step 3 keeps the cover letter and form answers ready to copy', async () => {
    jobResume.current = SAVED_RESUME;
    const { user } = renderKit();

    // Each part has its own tab with its buttons.
    await user.click(await screen.findByRole('tab', { name: 'Cover letter' }));
    await user.click(screen.getByRole('button', { name: 'Copy cover letter' }));
    expect(await navigator.clipboard.readText()).toBe(SAVED_RESUME.coverLetter);
    expect(screen.getByRole('link', { name: 'Download the cover letter as PDF' })).toHaveAttribute(
      'href',
      `${jobResumeUrl('job-1')}/cover-letter.pdf`,
    );
    await user.click(screen.getByRole('tab', { name: 'Form answers' }));
    await user.click(screen.getByRole('button', { name: 'Copy form answers' }));
    expect(await navigator.clipboard.readText()).toBe(SAVED_RESUME.formAnswers);
  });

  it('step 3 copies the Claude in Chrome prompt and opens the posting', async () => {
    jobResume.current = SAVED_RESUME;
    const { user, calls, open } = renderKit();
    const downloads = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    const realFetch = globalThis.fetch;
    const files = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation((input, init) =>
        (input instanceof Request ? input.url : input.toString()).endsWith('.pdf')
          ? Promise.resolve(new Response('%PDF'))
          : realFetch(input, init),
      );
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();

    // The box above the button starts ticked: the resume PDF downloads first, the cover
    // letter after it.
    expect(
      await screen.findByRole('checkbox', { name: 'Also download resume + cover letter (PDF)' }),
    ).toBeChecked();
    await user.click(await screen.findByRole('button', { name: 'Copy prompt and open posting' }));
    await vi.waitFor(() => {
      expect(downloads).toHaveBeenCalledTimes(2);
    });
    downloads.mockRestore();
    files.mockRestore();

    const prompt = await navigator.clipboard.readText();
    expect(prompt).toContain('upload boxes for me');
    expect(prompt).toBe(chromePrompt(makeJob()));
    expect(prompt).toContain(applyKitUrl('job-1'));
    expect(prompt).toContain('Never click Submit');
    expect(open).toHaveBeenCalledWith('https://example.com/jobs/1', '_blank', 'noopener');
    // Opening the posting asks "Did you apply?" later.
    expect(calls.started).toEqual(['job-1']);
  });

  it('step 3 copies without downloading once you untick the box', async () => {
    jobResume.current = SAVED_RESUME;
    localStorage.setItem('jobsearch.alsoDownloadPdfs', 'off');
    const { user } = renderKit();
    const downloads = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    const box = await screen.findByRole('checkbox', {
      name: 'Also download resume + cover letter (PDF)',
    });
    expect(box).not.toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Copy prompt and open posting' }));
    expect(downloads).not.toHaveBeenCalled();
    await user.click(box);
    expect(localStorage.getItem('jobsearch.alsoDownloadPdfs')).toBe('on');
    localStorage.removeItem('jobsearch.alsoDownloadPdfs');
    downloads.mockRestore();
  });

  it('marks the job Applied, or asks again later', async () => {
    const { user, calls } = renderKit(makeJob(), true);

    await user.click(await screen.findByRole('button', { name: 'Not yet' }));
    expect(calls.answered).toEqual(['job-1']);
    await user.click(screen.getByRole('button', { name: 'Yes, mark Applied' }));
    expect(calls.status).toEqual(['APPLIED']);
  });

  it('says when the job is already applied for', async () => {
    renderKit(makeJob({ applicationStatus: 'INTERVIEWING' }));
    expect(await screen.findByText('On your tracker as applied.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Yes, mark Applied' })).not.toBeInTheDocument();
  });

  it('asks for the Application answers when the profile has none', async () => {
    server.use(
      api.query('MyProfile', () =>
        HttpResponse.json({
          data: {
            myProfile: { ...PROFILE, phone: '', address: '', workPermit: '', noticePeriod: '' },
          },
        }),
      ),
    );
    renderKit();
    expect(await screen.findByText(/Add your Application answers/)).toBeInTheDocument();
  });
});
