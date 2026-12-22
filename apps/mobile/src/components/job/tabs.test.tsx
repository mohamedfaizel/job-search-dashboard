import type { JobInsights, JobMatch } from '@jobsearch/data';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import * as Clipboard from 'expo-clipboard';
import { fakeApi, job, user } from '../../test/fakeApi';
import { renderApp } from '../../test/render';
import { AiScoreTab, verdict } from './AiScoreTab';
import { FitTab } from './FitTab';
import { MessagesTab } from './MessagesTab';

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
    stories: [],
    storiesInLetter: true,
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
