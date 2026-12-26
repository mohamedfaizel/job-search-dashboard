import type { JobInsights, JobResume } from '@jobsearch/data';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import * as Clipboard from 'expo-clipboard';
import { Linking } from 'react-native';
import { fakeApi, job } from '../../../test/fakeApi';
import { Directory, fakeFiles } from '../../../test/fakeFileSystem';
import { pickFromMenu } from '../../../test/menu';
import { renderApp } from '../../../test/render';
import { ApplyKitTab } from '../ApplyKitTab';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('expo-clipboard', () => ({
  setStringAsync: jest.fn(() => Promise.resolve(true)),
  getStringAsync: jest.fn(() => Promise.resolve('# Ada\nPasted reply')),
}));
jest.mock('expo-sharing', () => ({ shareAsync: jest.fn(() => Promise.resolve()) }));

afterEach(() => {
  jest.restoreAllMocks();
});

const ad = job({
  id: '7',
  title: 'Data Engineer',
  url: 'https://jobs.example.com/7',
  company: { id: 3, name: 'HelloFresh', logoUrl: null },
});

const kit = {
  text: '# Ada\nData engineer',
  coverLetter: 'Dear HelloFresh team',
  formAnswers: 'Notice period: 1 month',
  claudeCheck: 'Placed SQL. Kotlin skipped.',
  stillMissing: ['Kotlin'],
  score: 88,
  updatedAt: '2026-12-15T10:00:00.000Z',
} as JobResume;

function insights(over: Partial<JobInsights> = {}): JobInsights {
  return {
    jobId: '7',
    score: 71,
    prompt: 'Write my kit for Data Engineer',
    skills: [
      { term: 'SQL', inResume: true, youHave: false, relatedTo: null },
      { term: 'Kotlin', inResume: false, youHave: false, relatedTo: null },
    ],
    keywords: [{ term: 'ETL', inResume: false, youHave: false, relatedTo: null }],
    jobResume: null,
    ...over,
  } as JobInsights;
}

function api(over: Parameters<typeof fakeApi>[0] = {}, data = insights()) {
  return fakeApi({
    JobInsights: () => ({ data: { jobInsights: data } }),
    ApplyQueue: () => ({ data: { myApplyQueue: [] } }),
    ...over,
  });
}

/** Without a kit the tab opens on Rewrite my resume; the keywords are step 2. */
async function openKeywords() {
  await screen.findByRole('button', { name: /^Apply kit steps: 1 Rewrite/ });
  await pickFromMenu('Apply kit steps', '2 Keywords and write');
}

describe('Apply kit step 1', () => {
  it('ticks or leaves out the missing keywords', async () => {
    const calls = api({
      SetHaveTerm: () => ({ data: { setHaveTerm: insights() } }),
      RemoveInsightTerm: () => ({ errors: [{ message: 'Try again.' }] }),
    });
    await renderApp(<ApplyKitTab job={ad} />);
    await openKeywords();
    expect(await screen.findByText('Your resume covers 71% now.')).toBeOnTheScreen();
    expect(screen.getByLabelText('SQL: in your resume')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'I have ETL' }));
    await waitFor(() => {
      expect(calls).toContainEqual({
        operation: 'SetHaveTerm',
        variables: { jobId: '7', term: 'ETL', have: true, keyword: true },
      });
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Leave out Kotlin' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Try again/);
  });

  it('copies the prompt, opens Claude and writes with your key', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const calls = api({
      AddToApplyQueue: () => ({ data: { addToApplyQueue: [] } }),
      WriteApplyQueueKits: () => ({
        data: {
          writeApplyQueueKits: {
            running: true,
            total: 1,
            done: 0,
            written: 0,
            failed: 0,
            reason: null,
            startedAt: null,
          },
        },
      }),
    });
    await renderApp(<ApplyKitTab job={ad} />);
    await openKeywords();
    await fireEvent.press(await screen.findByRole('button', { name: 'Copy' }));
    await waitFor(() => {
      expect(Clipboard.setStringAsync).toHaveBeenCalledWith('Write my kit for Data Engineer');
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Open Claude' }));
    expect(open).toHaveBeenCalledWith('https://claude.ai/new');
    await fireEvent.press(screen.getByRole('button', { name: 'Write with my key' }));
    expect(await screen.findByText(/^Started\./)).toBeOnTheScreen();
    expect(calls).toContainEqual({ operation: 'AddToApplyQueue', variables: { jobIds: ['7'] } });
    expect(calls).toContainEqual({
      operation: 'WriteApplyQueueKits',
      variables: { input: { resume: true, cover: true, answers: true, masterMin: 90 } },
    });
  });

  it('takes a queued job out of the Apply queue', async () => {
    const calls = api({
      ApplyQueue: () => ({ data: { myApplyQueue: [{ jobId: '7' }] } }),
      RemoveFromApplyQueue: () => ({ data: { removeFromApplyQueue: [] } }),
      AddToApplyQueue: () => ({ data: { addToApplyQueue: [] } }),
      WriteApplyQueueKits: () => ({ errors: [{ message: 'Add an AI key first.' }] }),
    });
    await renderApp(<ApplyKitTab job={ad} />);
    await openKeywords();
    await fireEvent.press(await screen.findByRole('button', { name: 'Take out of Apply queue' }));
    await waitFor(() => {
      expect(calls).toContainEqual({
        operation: 'RemoveFromApplyQueue',
        variables: { jobIds: ['7'] },
      });
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Write with my key' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Add an AI key first/);
  });
});

describe('Apply kit step 2', () => {
  it('pastes and saves the reply', async () => {
    const calls = api({
      SaveJobResumeText: () => ({ data: { saveJobResumeText: insights() } }),
    });
    await renderApp(<ApplyKitTab job={ad} />);
    await screen.findByRole('button', { name: /^Apply kit steps: 1 Rewrite/ });
    await pickFromMenu('Apply kit steps', '3 Paste the reply');
    await fireEvent.press(screen.getByRole('button', { name: 'Paste from clipboard' }));
    await waitFor(() => {
      expect(screen.getByLabelText("Claude's reply")).toHaveDisplayValue('# Ada\nPasted reply');
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Save reply' }));
    await waitFor(() => {
      expect(calls).toContainEqual({
        operation: 'SaveJobResumeText',
        variables: { jobId: '7', text: '# Ada\nPasted reply' },
      });
    });
  });

  it('edits the saved parts and shows the notes and missing keywords', async () => {
    const calls = api(
      { EditJobResume: () => ({ errors: [{ message: 'Too long.' }] }) },
      insights({ jobResume: kit }),
    );
    await renderApp(<ApplyKitTab job={ad} />);
    await screen.findByRole('button', { name: 'Apply kit steps: 4 PDFs and apply' });
    await pickFromMenu('Apply kit steps', '3 Paste the reply');
    expect(screen.getByText('Fit before 71% · after 88%')).toBeOnTheScreen();
    expect(screen.getByText('Placed SQL. Kotlin skipped.')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'I have Kotlin' })).toBeOnTheScreen();
    const save = screen.getByRole('button', { name: 'Save changes' });
    expect(save).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText('Cover letter'), 'Hello team');
    await fireEvent.press(save);
    expect(await screen.findByRole('alert')).toHaveTextContent(/Too long/);
    expect(calls).toContainEqual({
      operation: 'EditJobResume',
      variables: {
        jobId: '7',
        resume: kit.text,
        coverLetter: 'Hello team',
        formAnswers: kit.formAnswers,
      },
    });
  });
});

describe('Apply kit step 3', () => {
  it('shows the resume and cover letter PDFs, the answers, and marks the job applied', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const calls = api(
      {
        UpdateJobStatus: () => ({
          data: { updateJobStatus: { id: '7', applicationStatus: 'APPLIED' } },
        }),
      },
      insights({ jobResume: kit }),
    );
    await renderApp(<ApplyKitTab job={ad} />);
    expect(await screen.findByTestId('pdf')).toBeOnTheScreen();
    expect(calls).toContainEqual({
      operation: 'GET',
      variables: { url: expect.stringMatching(/\/job-resume\/7\/resume\.pdf$/) as string },
    });
    await pickFromMenu('PDF', 'Cover letter');
    await waitFor(() => {
      expect(calls).toContainEqual({
        operation: 'GET',
        variables: { url: expect.stringMatching(/\/job-resume\/7\/cover-letter\.pdf$/) as string },
      });
    });
    expect(screen.getByText('Notice period: 1 month')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Open the ad' }));
    expect(open).toHaveBeenCalledWith('https://jobs.example.com/7');
    await fireEvent.press(screen.getByRole('button', { name: 'I applied' }));
    await waitFor(() => {
      expect(calls).toContainEqual({
        operation: 'UpdateJobStatus',
        variables: { id: '7', status: 'APPLIED' },
      });
    });
  });

  it('downloads both PDFs as the ad opens, into the folder picked once', async () => {
    fakeFiles.clear();
    jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    api({}, insights({ jobResume: kit }));
    await renderApp(<ApplyKitTab job={ad} />);
    const box = await screen.findByRole('checkbox', {
      name: 'Also download resume + cover letter (PDF)',
    });
    expect(box).toBeChecked();
    await fireEvent.press(screen.getByRole('button', { name: 'Open the ad' }));
    await waitFor(() => {
      expect(fakeFiles.has('content://downloads/cover-letter.pdf')).toBe(true);
    });
    expect(fakeFiles.has('content://downloads/resume.pdf')).toBe(true);
    // The folder is kept: no picker next time.
    expect(fakeFiles.get('file:///docs/downloads.json')).toContain('content://downloads');

    // Unticked, opening the ad downloads nothing, and the choice is kept.
    await fireEvent.press(box);
    expect(box).not.toBeChecked();
    fakeFiles.delete('content://downloads/resume.pdf');
    await fireEvent.press(screen.getByRole('button', { name: 'Open the ad' }));
    expect(fakeFiles.has('content://downloads/resume.pdf')).toBe(false);
    expect(fakeFiles.get('file:///docs/downloads.json')).toContain('"also":false');
  });

  it('downloads one PDF with its own button, and asks again for a folder it lost', async () => {
    fakeFiles.clear();
    fakeFiles.set('file:///docs/downloads.json', JSON.stringify({ folder: 'content://old' }));
    Directory.broken = true;
    const picked = jest.spyOn(Directory, 'pickDirectoryAsync').mockImplementation(() => {
      Directory.broken = false;
      return Promise.resolve(new Directory('content://new'));
    });
    api({}, insights({ jobResume: kit }));
    await renderApp(<ApplyKitTab job={ad} />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Download Resume PDF' }));
    expect(await screen.findByText('Saved in your downloads folder.')).toBeOnTheScreen();
    expect(picked).toHaveBeenCalledTimes(1);
    expect(fakeFiles.has('content://new/resume.pdf')).toBe(true);
  });

  it('says nothing when you close the folder picker, and shows a failed download', async () => {
    fakeFiles.clear();
    Directory.picked = null;
    api({}, insights({ jobResume: kit }));
    await renderApp(<ApplyKitTab job={ad} />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Download Resume PDF' }));
    await waitFor(() => {
      expect(fakeFiles.has('file:///docs/downloads.json')).toBe(false);
    });
    expect(screen.queryByText('Saved in your downloads folder.')).toBeNull();
    Directory.picked = 'content://downloads';

    // The PDF itself fails: the button says so.
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('', { status: 500 }));
    await fireEvent.press(screen.getByRole('button', { name: 'Download Resume PDF' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Could not download the PDF/);
  });

  it('says a job is already on the tracker and shows a failed status change', async () => {
    api({}, insights({ jobResume: { ...kit, coverLetter: '', formAnswers: '' } }));
    await renderApp(<ApplyKitTab job={{ ...ad, applicationStatus: 'INTERVIEWING', url: null }} />);
    expect(await screen.findByText('On your tracker as applied.')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /^PDF: / })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Open the ad' })).toBeNull();
  });

  it('shows why the kit could not load', async () => {
    fakeApi({ JobInsights: () => ({ errors: [{ message: 'Job 7 was not found.' }] }) });
    await renderApp(<ApplyKitTab job={ad} />);
    expect(await screen.findByRole('alert', {}, { timeout: 5000 })).toHaveTextContent(
      /Job 7 was not found/,
    );
  });
});

describe('Apply kit step 1: Rewrite my resume', () => {
  const REWRITE = {
    changes: [
      {
        line: 2,
        action: 'REWORD',
        old: 'Data engineer',
        text: 'Data engineer for SQL pipelines',
        before: null,
        why: 'The ad asks for SQL',
        keep: true,
        blocked: null,
        mine: false,
      },
      {
        line: 3,
        action: 'CUT',
        old: 'Hobbies',
        text: '',
        before: null,
        why: 'Not needed',
        keep: false,
        blocked: null,
        mine: true,
      },
      {
        line: 4,
        action: 'MOVE',
        old: 'SQL',
        text: '',
        before: 2,
        why: 'First',
        keep: false,
        blocked: 'Kubernetes is not in your resume',
        mine: false,
      },
    ],
    scoreBefore: 71,
    scoreAfter: 89,
    unchanged: 12,
    text: '# Ada\nData engineer for SQL pipelines',
    preview: [],
  };

  it('rewrites with your key, and keeps or undoes each line', async () => {
    let current: typeof REWRITE | null = null;
    const calls = api({
      MyApiKeys: () => ({ data: { myApiKeys: [{ kind: 'GEMINI' }] } }),
      JobRewrite: () => ({ data: { jobRewrite: current } }),
      RewriteResume: () => {
        current = REWRITE;
        return { data: { rewriteResume: REWRITE } };
      },
      ChooseRewrite: () => ({ data: { chooseRewrite: REWRITE } }),
    });
    await renderApp(<ApplyKitTab job={ad} />);
    expect(await screen.findByText(/covers 71% of this job/)).toBeOnTheScreen();
    await fireEvent.press(await screen.findByRole('button', { name: 'Rewrite my resume' }));
    expect(await screen.findByLabelText('Kit score 89%')).toBeOnTheScreen();
    expect(screen.getByText('↑ from 71% · 12 lines unchanged')).toBeOnTheScreen();
    expect(screen.getByText('(line taken out)')).toBeOnTheScreen();
    expect(screen.getByText('(moved before line 2)')).toBeOnTheScreen();
    expect(screen.getByText('Blocked: Kubernetes is not in your resume')).toBeOnTheScreen();
    // A blocked line has no ✓ or ✕.
    expect(screen.queryByRole('button', { name: 'Keep the change to line 4' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Undo the change to line 2' }));
    await waitFor(() => {
      expect(calls).toContainEqual({
        operation: 'ChooseRewrite',
        variables: { jobId: '7', line: 2, keep: false },
      });
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Keep all ticked' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Undo all' }));
    await waitFor(() => {
      expect(calls).toContainEqual({
        operation: 'ChooseRewrite',
        variables: { jobId: '7', line: null, keep: false },
      });
    });
  });

  it('without a key, copies the prompt and reads the chat reply', async () => {
    const calls = api({
      MyApiKeys: () => ({ data: { myApiKeys: [] } }),
      JobRewrite: () => ({ data: { jobRewrite: null } }),
      RewritePrompt: () => ({ data: { rewritePrompt: 'Rewrite my resume for this job.' } }),
      SaveRewriteReply: () => ({ errors: [{ message: 'This reply has no changes list.' }] }),
    });
    await renderApp(<ApplyKitTab job={ad} />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Copy' }));
    await waitFor(() => {
      expect(Clipboard.setStringAsync).toHaveBeenCalledWith('Rewrite my resume for this job.');
    });
    await fireEvent.press(screen.getByRole('button', { name: "Paste the chat's reply" }));
    await waitFor(() => {
      expect(screen.getByLabelText("The chat's reply")).toHaveDisplayValue('# Ada\nPasted reply');
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Read the reply' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/no changes list/);
    expect(calls).toContainEqual({
      operation: 'SaveRewriteReply',
      variables: { jobId: '7', text: '# Ada\nPasted reply' },
    });
  });

  it('answers a question from the real form and copies it', async () => {
    let n = 0;
    api({
      MyApiKeys: () => ({ data: { myApiKeys: [] } }),
      JobRewrite: () => ({ data: { jobRewrite: null } }),
      RewritePrompt: () => ({ data: { rewritePrompt: 'p' } }),
      AnswerFormQuestion: (vars) => {
        n += 1;
        return n === 1
          ? {
              data: {
                answerFormQuestion: {
                  question: vars.question,
                  answer: '1 month',
                  source: 'PROFILE',
                },
              },
            }
          : { errors: [{ message: 'The AI sent no answer.' }] };
      },
    });
    await renderApp(<ApplyKitTab job={ad} />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Questions' }));
    const box = await screen.findByLabelText('A question from the real form');
    await fireEvent.changeText(box, 'Notice period?');
    await fireEvent.press(screen.getByRole('button', { name: 'Answer + copy' }));
    expect(await screen.findByText('Notice period? · from your profile')).toBeOnTheScreen();
    await waitFor(() => {
      expect(Clipboard.setStringAsync).toHaveBeenCalledWith('1 month');
    });
    await fireEvent.changeText(box, 'Why us?');
    await fireEvent.press(screen.getByRole('button', { name: 'Answer + copy' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/no answer/);
  });

  it('opens the posting and copies the Claude in Chrome prompt from the Apply card', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    api({
      MyApiKeys: () => ({ data: { myApiKeys: [] } }),
      JobRewrite: () => ({ data: { jobRewrite: null } }),
      RewritePrompt: () => ({ data: { rewritePrompt: 'p' } }),
      SavedAnswers: () => ({ data: { savedAnswers: [] } }),
    });
    await renderApp(<ApplyKitTab job={ad} />);
    expect(await screen.findByText('2. Open Claude extension')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Apply' }));
    expect(open).toHaveBeenCalledWith('https://jobs.example.com/7');
    await waitFor(() => {
      expect(Clipboard.setStringAsync).toHaveBeenCalledWith(
        expect.stringContaining('Never click Submit'),
      );
    });
    expect(await screen.findByText('Prompt copied')).toBeOnTheScreen();
    // A second tap on the open CV card closes its section.
    await fireEvent.press(screen.getByRole('button', { name: 'CV' }));
    expect(screen.queryByText(/covers 71% of this job/)).toBeNull();
  });

  it('says when a job has no posting link', async () => {
    api({
      MyApiKeys: () => ({ data: { myApiKeys: [] } }),
      JobRewrite: () => ({ data: { jobRewrite: null } }),
      RewritePrompt: () => ({ data: { rewritePrompt: 'p' } }),
    });
    await renderApp(<ApplyKitTab job={{ ...ad, url: null }} />);
    expect(await screen.findByText('This job has no link to its posting.')).toBeOnTheScreen();
  });

  it('writes a line in your own words', async () => {
    let fail = true;
    const calls = api({
      MyApiKeys: () => ({ data: { myApiKeys: [{ kind: 'GEMINI' }] } }),
      JobRewrite: () => ({ data: { jobRewrite: REWRITE } }),
      EditRewriteLine: () =>
        fail
          ? { errors: [{ message: 'This line is not in your resume.' }] }
          : { data: { editRewriteLine: REWRITE } },
    });
    await renderApp(<ApplyKitTab job={ad} />);
    expect(await screen.findByText('edited by you')).toBeOnTheScreen();
    expect(screen.getByText('1 change')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Change line 2 yourself' }));
    const box = screen.getByLabelText('Change line 2 yourself');
    expect(box).toHaveDisplayValue('Data engineer for SQL pipelines');
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Change line 3 yourself' }));
    expect(screen.getByLabelText('Change line 3 yourself')).toHaveDisplayValue('Hobbies');
    await fireEvent.changeText(screen.getByLabelText('Change line 3 yourself'), 'Running');
    await fireEvent.press(screen.getByRole('button', { name: 'Keep my wording' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/not in your resume/);
    fail = false;
    await fireEvent.press(screen.getByRole('button', { name: 'Keep my wording' }));
    await waitFor(() => {
      expect(calls).toContainEqual({
        operation: 'EditRewriteLine',
        variables: { jobId: '7', line: 3, text: 'Running' },
      });
    });
  });

  it('shows, changes and rewrites the cover letter', async () => {
    const calls = api(
      {
        MyApiKeys: () => ({ data: { myApiKeys: [{ kind: 'GEMINI' }] } }),
        JobRewrite: () => ({ data: { jobRewrite: null } }),
        SaveCoverLetter: (vars) => ({
          data: {
            saveCoverLetter: insights({
              jobResume: { ...kit, coverLetter: vars.coverLetter as string },
            }),
          },
        }),
        WriteCoverLetter: () => ({ data: { writeCoverLetter: true } }),
      },
      insights({ jobResume: kit }),
    );
    await renderApp(<ApplyKitTab job={ad} />);
    await screen.findByRole('button', { name: /^Apply kit steps: / });
    await pickFromMenu('Apply kit steps', '1 Rewrite my resume');
    await fireEvent.press(await screen.findByRole('button', { name: 'Cover letter' }));
    expect(await screen.findByText('Dear HelloFresh team')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Change the letter' }));
    await fireEvent.changeText(screen.getByLabelText('Your cover letter text'), 'Dear team, hello');
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(calls).toContainEqual({
        operation: 'SaveCoverLetter',
        variables: { jobId: '7', coverLetter: 'Dear team, hello' },
      });
    });
    await fireEvent.press(await screen.findByRole('button', { name: 'Change the letter' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Write it again' }));
    await waitFor(() => {
      expect(calls).toContainEqual({ operation: 'WriteCoverLetter', variables: { jobId: '7' } });
    });
  });

  it('without a letter or a key, says the cover letter needs a key', async () => {
    api({
      MyApiKeys: () => ({ data: { myApiKeys: [] } }),
      JobRewrite: () => ({ data: { jobRewrite: null } }),
      RewritePrompt: () => ({ data: { rewritePrompt: 'p' } }),
    });
    await renderApp(<ApplyKitTab job={ad} />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Cover letter' }));
    expect(await screen.findByText(/Needs your AI key/)).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Write it' })).toBeNull();
  });
});
