import type { JobInsights, JobMatch } from '@jobsearch/data';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import * as Clipboard from 'expo-clipboard';
import { Share } from 'react-native';
import { fakeApi, job, user } from '../../test/fakeApi';
import { renderApp } from '../../test/render';
import { AiScoreTab, verdict } from './AiScoreTab';
import { ApplyKitTab } from './ApplyKitTab';
import { FitTab } from './FitTab';
import { InterviewTab } from './InterviewTab';
import { MessagesTab } from './MessagesTab';
import { SalaryTab } from './SalaryTab';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(() => Promise.resolve(true)) }));

afterEach(() => {
  jest.restoreAllMocks();
  jest.mocked(Clipboard.setStringAsync).mockClear();
});

const ad = job({
  id: '7',
  title: 'Data Engineer',
  company: { id: 3, name: 'HelloFresh', logoUrl: null },
});

function insights(over: Partial<JobInsights> = {}) {
  return {
    jobId: '7',
    hasResume: true,
    score: 71.6,
    skillsCoverage: 50,
    keywordsCoverage: 80,
    titleMatch: null,
    germanRequired: false,
    germanLevel: null,
    resumeLanguage: 'en',
    skills: [
      { term: 'SQL', inResume: true, youHave: false, relatedTo: null },
      { term: 'Kotlin', inResume: false, youHave: false, relatedTo: null },
    ],
    jobResume: null,
    interviewAt: null,
    interviewPrep: null,
    interviewPrompt: 'Prep me for Data Engineer',
    ...over,
  };
}

describe('FitTab', () => {
  it('shows the Fit, its parts and each skill', async () => {
    fakeApi({ JobInsights: () => ({ data: { jobInsights: insights() } }) });
    await renderApp(<FitTab jobId="7" />);
    expect(await screen.findByText('Fit 72%')).toBeOnTheScreen();
    expect(screen.getByText('Skills: 50%')).toBeOnTheScreen();
    expect(screen.getByText('Keywords: 80%')).toBeOnTheScreen();
    expect(screen.getByText('Job title: –')).toBeOnTheScreen();
    expect(screen.getByLabelText('SQL: you have it')).toBeOnTheScreen();
    expect(screen.getByLabelText('Kotlin: missing')).toBeOnTheScreen();
  });

  it('adds a missing skill with "I have this"', async () => {
    const calls = fakeApi({
      JobInsights: () => ({ data: { jobInsights: insights() } }),
      SetHaveTerm: () => ({ data: { setHaveTerm: insights() } }),
    });
    await renderApp(<FitTab jobId="7" />);
    await fireEvent.press(await screen.findByRole('button', { name: 'I have this' }));
    await waitFor(() => {
      expect(calls).toContainEqual({
        operation: 'SetHaveTerm',
        variables: { jobId: '7', term: 'Kotlin', have: true },
      });
    });
  });

  it('says what is missing without a resume, and when German is needed', async () => {
    fakeApi({
      JobInsights: () => ({
        data: {
          jobInsights: insights({
            hasResume: false,
            score: null,
            skills: [],
            germanRequired: true,
            germanLevel: 'B2',
          }),
        },
      }),
    });
    await renderApp(<FitTab jobId="7" />);
    expect(await screen.findByText(/Upload your resume on the website/)).toBeOnTheScreen();
    expect(screen.getByText('Needs German (B2)')).toBeOnTheScreen();
    expect(screen.getByText('The ad names no skills we know.')).toBeOnTheScreen();
  });

  it('shows the error when it could not load', async () => {
    fakeApi({ JobInsights: () => ({ errors: [{ message: 'Job 7 was not found.' }] }) });
    await renderApp(<FitTab jobId="7" />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/Job 7 was not found/);
  });
});

const READY: JobMatch = {
  jobId: '7',
  status: 'READY',
  error: null,
  score: 81,
  keywordMatchBefore: null,
  keywordMatch: 70,
  skillsCoverage: 90,
  titleMatch: null,
  sectionCompleteness: 100,
  dateConsistency: 100,
  missingKeywords: ['Kafka', 'dbt'],
  injectableKeywords: [],
  recommendations: ['Name Kafka in your last job'],
  resumeFileName: 'cv.pdf',
  startedAt: '2026-12-01T10:00:00.000Z',
  finishedAt: '2026-12-01T10:01:00.000Z',
  outdated: true,
};

describe('AiScoreTab', () => {
  it('names the steps like the website', () => {
    expect(verdict(80)).toBe('strong');
    expect(verdict(60)).toBe('partial');
    expect(verdict(20)).toBe('weak');
  });

  it('starts a score when there is none', async () => {
    const calls = fakeApi({
      JobMatch: () => ({ data: { jobMatch: null } }),
      MatchJob: () => ({ data: { matchJob: { ...READY, status: 'PENDING', score: null } } }),
    });
    await renderApp(<AiScoreTab jobId="7" />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Score my resume' }));
    await waitFor(() => {
      expect(calls).toContainEqual({ operation: 'MatchJob', variables: { jobId: '7' } });
    });
  });

  it('shows a ready score with its parts, gaps and tips', async () => {
    fakeApi({ JobMatch: () => ({ data: { jobMatch: READY } }) });
    await renderApp(<AiScoreTab jobId="7" />);
    expect(await screen.findByText('Strong fit')).toBeOnTheScreen();
    expect(screen.getByText('Keywords: 70%')).toBeOnTheScreen();
    expect(screen.getByText('Job title: –')).toBeOnTheScreen();
    expect(screen.getByText('Missing from your resume: Kafka, dbt')).toBeOnTheScreen();
    expect(screen.getByText('• Name Kafka in your last job')).toBeOnTheScreen();
    expect(screen.getByText(/newer resume since this score/)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Score again' })).toBeOnTheScreen();
  });

  it('shows progress while it runs and the error when it failed', async () => {
    fakeApi({ JobMatch: () => ({ data: { jobMatch: { ...READY, status: 'PENDING' } } }) });
    const first = await renderApp(<AiScoreTab jobId="7" />);
    expect(await screen.findByText('Scoring your resume…')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Score again' })).toBeNull();
    await first.unmount();
    jest.restoreAllMocks();
    fakeApi({
      JobMatch: () => ({ data: { jobMatch: { ...READY, status: 'FAILED', error: 'No key' } } }),
    });
    await renderApp(<AiScoreTab jobId="7" />);
    expect(await screen.findByRole('alert')).toHaveTextContent('The score failed: No key');
  });

  it('says when starting failed', async () => {
    fakeApi({
      JobMatch: () => ({ data: { jobMatch: null } }),
      MatchJob: () => ({ errors: [{ message: 'Add an AI key first.' }] }),
    });
    await renderApp(<AiScoreTab jobId="7" />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Score my resume' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Add an AI key first/);
  });
});

describe('ApplyKitTab', () => {
  const kit = {
    text: '# Ada\nData engineer',
    coverLetter: 'Dear HelloFresh team',
    formAnswers: '',
  };

  it('shows the kit parts to copy and share', async () => {
    const share = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    fakeApi({
      JobInsights: () => ({ data: { jobInsights: insights({ jobResume: kit as never }) } }),
      ApplyQueue: () => ({ data: { myApplyQueue: [] } }),
    });
    await renderApp(<ApplyKitTab jobId="7" />);
    expect(await screen.findByText(/Your kit for this job is ready/)).toBeOnTheScreen();
    expect(screen.getByText('Dear HelloFresh team')).toBeOnTheScreen();
    // Empty parts are left out.
    expect(screen.queryByText('Form answers')).toBeNull();
    await fireEvent.press(screen.getAllByRole('button', { name: 'Copy' })[1]!);
    await waitFor(() => {
      expect(Clipboard.setStringAsync).toHaveBeenCalledWith('Dear HelloFresh team');
    });
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeOnTheScreen();
    await fireEvent.press(screen.getAllByRole('button', { name: 'Share' })[0]!);
    expect(share).toHaveBeenCalledWith({ message: '# Ada\nData engineer', title: 'Resume' });
  });

  it('puts a job without a kit in the Apply queue', async () => {
    const calls = fakeApi({
      JobInsights: () => ({ data: { jobInsights: insights() } }),
      ApplyQueue: () => ({ data: { myApplyQueue: [] } }),
      AddToApplyQueue: () => ({ data: { addToApplyQueue: [] } }),
    });
    await renderApp(<ApplyKitTab jobId="7" />);
    expect(await screen.findByText(/No kit for this job yet/)).toBeOnTheScreen();
    await fireEvent.press(await screen.findByRole('button', { name: 'Add to Apply queue' }));
    await waitFor(() => {
      expect(calls).toContainEqual({ operation: 'AddToApplyQueue', variables: { jobIds: ['7'] } });
    });
  });

  it('takes a queued job out, and says when that failed', async () => {
    const calls = fakeApi({
      JobInsights: () => ({ data: { jobInsights: insights() } }),
      ApplyQueue: () => ({
        data: {
          myApplyQueue: [
            {
              jobId: '7',
              title: 'Data Engineer',
              company: 'HelloFresh',
              url: null,
              ready: false,
              addedAt: '2026-12-01T10:00:00.000Z',
              number: 1,
            },
          ],
        },
      }),
      RemoveFromApplyQueue: () => ({ errors: [{ message: 'Try again later.' }] }),
    });
    await renderApp(<ApplyKitTab jobId="7" />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Remove from Apply queue' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Try again later/);
    expect(calls).toContainEqual({
      operation: 'RemoveFromApplyQueue',
      variables: { jobIds: ['7'] },
    });
  });
});

describe('InterviewTab', () => {
  it('shows the date and prep, and saves a pasted answer', async () => {
    const calls = fakeApi({
      JobInsights: () => ({
        data: {
          jobInsights: insights({
            interviewAt: '2026-12-18T09:00:00.000Z',
            interviewPrep: { text: 'Tell me about Kafka', updatedAt: '2026-12-10T09:00:00.000Z' },
          }),
        },
      }),
      SaveInterviewPrep: () => ({ data: { saveInterviewPrep: insights() } }),
    });
    await renderApp(<InterviewTab jobId="7" />);
    expect(await screen.findByText(/^Your interview: Dec 18, 2026/)).toBeOnTheScreen();
    expect(screen.getByText('Tell me about Kafka')).toBeOnTheScreen();
    const save = screen.getByRole('button', { name: 'Save prep' });
    expect(save).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText("Paste the chat's answer"), ' My answer ');
    await fireEvent.press(save);
    await waitFor(() => {
      expect(calls).toContainEqual({
        operation: 'SaveInterviewPrep',
        variables: { jobId: '7', text: 'My answer' },
      });
    });
    await waitFor(() => {
      expect(screen.getByLabelText("Paste the chat's answer")).toHaveDisplayValue('');
    });
  });

  it('copies the prep prompt and says when saving failed', async () => {
    fakeApi({
      JobInsights: () => ({ data: { jobInsights: insights() } }),
      SaveInterviewPrep: () => ({ errors: [{ message: 'Too long.' }] }),
    });
    await renderApp(<InterviewTab jobId="7" />);
    expect(await screen.findByText(/No interview date yet/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Copy' }));
    await waitFor(() => {
      expect(Clipboard.setStringAsync).toHaveBeenCalledWith('Prep me for Data Engineer');
    });
    await fireEvent.changeText(screen.getByLabelText("Paste the chat's answer"), 'x');
    await fireEvent.press(screen.getByRole('button', { name: 'Save prep' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Too long/);
  });
});

const RESEARCH = {
  currency: 'EUR',
  basis: 'TITLE',
  sampleSize: 12,
  estimatedCount: 0,
  low: 58000,
  median: 66000,
  high: 74000,
  jobMin: null,
  jobMax: null,
  ask: 74000,
  examples: [],
  expectation: '',
  prompt: 'Help me negotiate',
};

describe('SalaryTab', () => {
  it('shows what similar jobs pay and scripts for your ask', async () => {
    fakeApi({ SalaryResearch: () => ({ data: { salaryResearch: RESEARCH } }) });
    await renderApp(<SalaryTab job={ad} />);
    expect(await screen.findByText('Yearly pay in 12 similar ads.')).toBeOnTheScreen();
    expect(screen.getByText(/^Low €58,000 · typical €66,000 · high €74,000$/)).toBeOnTheScreen();
    expect(screen.getByLabelText('Your ask, yearly (EUR)')).toHaveDisplayValue('74000');
    expect(screen.getByText('When they ask your salary expectation')).toBeOnTheScreen();
  });

  it('waits for an ask, and takes their offer', async () => {
    fakeApi({
      SalaryResearch: () => ({
        data: { salaryResearch: { ...RESEARCH, basis: 'NONE', low: null, ask: null } },
      }),
    });
    await renderApp(<SalaryTab job={ad} />);
    expect(await screen.findByText(/No salaries for similar jobs/)).toBeOnTheScreen();
    expect(screen.getByText(/Type the yearly amount you want/)).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText('Your ask, yearly (EUR)'), '70k');
    await fireEvent.changeText(screen.getByLabelText('Their offer, if you have one'), '65000');
    expect(await screen.findByText('When the offer is below your ask')).toBeOnTheScreen();
  });

  it('shows the error when salaries could not load', async () => {
    fakeApi({ SalaryResearch: () => ({ errors: [{ message: 'Salaries are down.' }] }) });
    await renderApp(<SalaryTab job={ad} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/Salaries are down/);
  });
});

describe('MessagesTab', () => {
  const profile = {
    firstName: 'Ada',
    lastName: 'Lovelace',
    headline: 'Data engineer',
    yearsExperience: 5,
    achievements: '- Cut costs by 30%\n- Led a team',
  };

  it('fills the messages from your profile and the job', async () => {
    fakeApi({
      Me: () => ({ data: { me: user } }),
      MyProfile: () => ({ data: { myProfile: profile } }),
      JobInsights: () => ({ data: { jobInsights: insights() } }),
    });
    await renderApp(<MessagesTab job={ad} />);
    expect(await screen.findByText('LinkedIn connection note')).toBeOnTheScreen();
    expect(screen.getByText(/^In English/)).toBeOnTheScreen();
    expect(screen.getAllByText(/HelloFresh/).length).toBeGreaterThan(0);
    await fireEvent.changeText(screen.getByLabelText('Their name (optional)'), 'Anna Schmidt');
    expect((await screen.findAllByText(/Anna/)).length).toBeGreaterThan(0);
    expect(screen.getByText(/\/300 characters$/)).toBeOnTheScreen();
  });

  it('writes in German when the job needs German, even with an empty profile', async () => {
    fakeApi({
      Me: () => ({ data: { me: user } }),
      MyProfile: () => ({ data: { myProfile: null } }),
      JobInsights: () => ({ data: { jobInsights: insights({ resumeLanguage: 'de' }) } }),
    });
    await renderApp(<MessagesTab job={ad} />);
    expect(await screen.findByText(/^In German/)).toBeOnTheScreen();
  });
});

describe('Offer helper on the Salary tab', () => {
  const offerJob = { ...ad, applicationStatus: 'OFFER' as const };
  const NOTE = {
    jobId: '7',
    notes: '## Your numbers\nAsk for about 74,000 EUR.',
    aiWritten: false,
    offerAmount: null,
    place: null,
    writtenAt: '2026-12-13T10:00:00Z',
  };

  it('says the notes are being written', async () => {
    fakeApi({
      SalaryResearch: () => ({ data: { salaryResearch: RESEARCH } }),
      OfferNote: () => ({ data: { offerNote: null } }),
    });
    await renderApp(<SalaryTab job={offerJob} />);
    expect(await screen.findByText(/Writing your offer notes/)).toBeOnTheScreen();
  });

  it('shows the notes, saves their offer and writes again', async () => {
    const calls = fakeApi({
      SalaryResearch: () => ({ data: { salaryResearch: RESEARCH } }),
      OfferNote: () => ({ data: { offerNote: NOTE } }),
      SetOfferAmount: (v) => ({
        data: {
          setOfferAmount: {
            ...NOTE,
            offerAmount: v['amount'],
            place: v['amount'] === null ? null : 'BELOW_MIDDLE',
          },
        },
      }),
      RewriteOfferNotes: () => ({
        data: { rewriteOfferNotes: { ...NOTE, aiWritten: true, notes: 'New AI notes' } },
      }),
    });
    await renderApp(<SalaryTab job={offerJob} />);
    expect(await screen.findByText('Standard tips (no AI key).')).toBeOnTheScreen();
    const input = screen.getByLabelText('Their offer, a year (EUR)');
    await fireEvent.changeText(input, 'abc');
    expect(screen.getByRole('button', { name: 'Save offer' })).toBeDisabled();
    await fireEvent.changeText(input, '60000');
    await fireEvent.press(screen.getByRole('button', { name: 'Save offer' }));
    expect(await screen.findByText(/is below the middle of the market/)).toBeOnTheScreen();
    expect(calls).toContainEqual({
      operation: 'SetOfferAmount',
      variables: { jobId: '7', amount: 60000 },
    });
    await fireEvent.changeText(input, '');
    await fireEvent.press(screen.getByRole('button', { name: 'Save offer' }));
    await waitFor(() => {
      expect(calls).toContainEqual({
        operation: 'SetOfferAmount',
        variables: { jobId: '7', amount: null },
      });
    });

    await fireEvent.press(screen.getByRole('button', { name: 'Write the notes again now' }));
    expect(await screen.findByText('Your AI wrote these notes.')).toBeOnTheScreen();
    expect(screen.getByText('New AI notes')).toBeOnTheScreen();
  });

  it('shows errors from reading and from writing again', async () => {
    fakeApi({
      SalaryResearch: () => ({ data: { salaryResearch: RESEARCH } }),
      OfferNote: () => ({ errors: [{ message: 'Notes are down.' }] }),
    });
    await renderApp(<SalaryTab job={offerJob} />);
    expect(await screen.findByText(/Notes are down/)).toBeOnTheScreen();
  });

  it('shows the error when writing again fails', async () => {
    fakeApi({
      SalaryResearch: () => ({ data: { salaryResearch: RESEARCH } }),
      OfferNote: () => ({ data: { offerNote: NOTE } }),
      RewriteOfferNotes: () => ({ errors: [{ message: 'AI is down.' }] }),
    });
    await renderApp(<SalaryTab job={offerJob} />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Write the notes again now' }));
    expect(await screen.findByText(/AI is down/)).toBeOnTheScreen();
  });
});
