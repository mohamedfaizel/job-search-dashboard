import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';
import type { Handler } from '../test/fakeApi';
import { fakeApi, job, user } from '../test/fakeApi';
import { renderApp } from '../test/render';
import { JobDetails } from './JobDetails';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), back: jest.fn() } }));

afterEach(() => {
  jest.restoreAllMocks();
});

const ad = job({
  id: '7',
  title: 'Data Engineer',
  company: { id: 3, name: 'HelloFresh', logoUrl: null },
  city: 'Berlin',
  workplace: 'REMOTE',
  fitScore: 64,
  url: 'https://jobs.example.com/7',
  salaryMinUsd: 90000,
  salaryMaxUsd: 120000,
  skills: ['SQL', 'Python'],
  description: 'We build data pipelines.',
  applicationStatus: 'SAVED',
});

/** The fake API; `failMove` makes the status change fail with that message. */
function api(over: Partial<typeof ad> = {}, failMove?: string) {
  return fakeApi({
    Me: () => ({ data: { me: user } }),
    Job: () => ({ data: { job: { ...ad, ...over } } }),
    UpdateJobStatus: (v) =>
      failMove
        ? { errors: [{ message: failMove }] }
        : { data: { updateJobStatus: { id: v['id'], applicationStatus: v['status'] } } },
  });
}

describe('JobDetails', () => {
  it('shows the job like the website popup', async () => {
    api();
    await renderApp(<JobDetails id="7" />);
    expect(await screen.findByRole('header', { name: 'Data Engineer' })).toBeOnTheScreen();
    expect(screen.getByText('HelloFresh')).toBeOnTheScreen();
    expect(screen.getByText('Berlin · Remote')).toBeOnTheScreen();
    expect(screen.getByText('Fit 64%')).toBeOnTheScreen();
    expect(screen.getByText('Salary: $90,000 – $120,000')).toBeOnTheScreen();
    expect(screen.getByText('Skills: SQL, Python')).toBeOnTheScreen();
    expect(screen.getByText('We build data pipelines.')).toBeOnTheScreen();
    expect(screen.getByRole('radio', { name: 'Saved' })).toBeChecked();
  });

  it('opens the ad in the browser', async () => {
    api();
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await renderApp(<JobDetails id="7" />);
    await fireEvent.press(await screen.findByRole('link', { name: 'Open the job ad' }));
    expect(open).toHaveBeenCalledWith('https://jobs.example.com/7');
  });

  it('moves the job on your tracker', async () => {
    const calls = api();
    await renderApp(<JobDetails id="7" />);
    await fireEvent.press(await screen.findByRole('radio', { name: 'Applied' }));
    await waitFor(() => {
      expect(calls).toContainEqual({
        operation: 'UpdateJobStatus',
        variables: { id: '7', status: 'APPLIED' },
      });
    });
  });

  it('says when the move failed', async () => {
    api({}, 'Job 7 was not found.');
    await renderApp(<JobDetails id="7" />);
    await fireEvent.press(await screen.findByRole('radio', { name: 'Offer' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Job 7 was not found/);
  });

  it('shows one end of the salary, no link and no ad text when the job has none', async () => {
    api({ salaryMinUsd: null, salaryMaxUsd: 80000, url: null, description: null, fitScore: null });
    await renderApp(<JobDetails id="7" />);
    expect(await screen.findByText('Salary: $80,000')).toBeOnTheScreen();
    expect(screen.getByText('This job has no ad text.')).toBeOnTheScreen();
    expect(screen.getByText('Fit –')).toBeOnTheScreen();
    expect(screen.queryByRole('link', { name: /Open the job ad/ })).toBeNull();
  });

  it('says when the job can’t be loaded', async () => {
    fakeApi({
      Me: () => ({ data: { me: user } }),
      Job: () => ({ errors: [{ message: 'Job 9 was not found.' }] }),
    });
    await renderApp(<JobDetails id="9" />);
    // The app asks once more before it gives up.
    expect(await screen.findByRole('alert', {}, { timeout: 5000 })).toHaveTextContent(
      /Job 9 was not found/,
    );
  });

  it('opens the other tabs from the tab menu', async () => {
    fakeApi({
      Me: () => ({ data: { me: user } }),
      Job: () => ({ data: { job: ad } }),
      PeopleEnabled: () => ({ data: { peopleEnabled: false } }),
      JobInsights: () => ({
        data: {
          jobInsights: {
            jobId: '7',
            hasResume: false,
            score: null,
            skills: [],
            germanRequired: false,
            jobResume: null,
          },
        },
      }),
    });
    await renderApp(<JobDetails id="7" />);
    expect(await screen.findByRole('button', { name: 'Job tabs: Job ad' })).toBeOnTheScreen();
    // Fit, Apply, People, Ad and the AI score, as on the website.
    expect(screen.getByText('4 of 5')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Job tabs: Job ad' }));
    expect(screen.getByRole('button', { name: 'AI score' })).toBeOnTheScreen();
    // People stays even when people finding is off: the message drafts live there.
    expect(screen.getByRole('button', { name: 'People' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Interview' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Fit' }));
    expect(await screen.findByText('Fit without AI')).toBeOnTheScreen();
    expect(screen.queryByRole('header', { name: 'Data Engineer' })).toBeNull();
  });
});

describe('AI score switched off by an admin', () => {
  it('leaves the AI score out of the tab menu, and a link to it opens the ad', async () => {
    fakeApi({
      Me: () => ({ data: { me: user } }),
      Job: () => ({ data: { job: ad } }),
      PeopleEnabled: () => ({ data: { peopleEnabled: false } }),
      AiScoreEnabled: () => ({ data: { aiScoreEnabled: false } }),
    });
    await renderApp(<JobDetails id="7" startTab="score" />);
    expect(await screen.findByRole('header', { name: 'Data Engineer' })).toBeOnTheScreen();
    await waitFor(() => {
      expect(screen.getByText('4 of 4')).toBeOnTheScreen();
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Job tabs: Job ad' }));
    expect(screen.queryByRole('button', { name: 'AI score' })).toBeNull();
  });
});

describe('Translate on the job ad', () => {
  function translateApi(translate: Handler, saved: string | null = null) {
    return fakeApi({
      Me: () => ({ data: { me: user } }),
      Job: () => ({ data: { job: { ...ad, language: 'de', description: 'Wir suchen dich.' } } }),
      JobTranslation: () => ({
        data: {
          jobTranslation: saved === null ? null : { jobId: '7', language: 'en', text: saved },
        },
      }),
      TranslateJob: translate,
    });
  }

  it('translates with your AI, then shows the original again', async () => {
    translateApi(() => ({
      data: { translateJob: { jobId: '7', language: 'en', text: 'We are looking for you.' } },
    }));
    await renderApp(<JobDetails id="7" />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Translate' }));
    expect(await screen.findByText('We are looking for you.')).toBeOnTheScreen();
    expect(screen.getByText('Translated into English by your AI')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Show original' }));
    expect(screen.getByText('Wir suchen dich.')).toBeOnTheScreen();
  });

  it('shows the saved translation without asking the AI', async () => {
    const calls = translateApi(() => ({ errors: [{ message: 'not asked' }] }), 'Saved text.');
    await renderApp(<JobDetails id="7" />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Translate' }));
    expect(await screen.findByText('Saved text.')).toBeOnTheScreen();
    expect(calls.map((c) => c.operation)).not.toContain('TranslateJob');
  });

  it('offers Google Translate when there is no AI key', async () => {
    translateApi(() => ({
      errors: [{ message: 'no key', extensions: { apiCode: 'AI_KEY_MISSING' } }],
    }));
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await renderApp(<JobDetails id="7" />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Translate' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/API keys/);
    await fireEvent.press(screen.getByRole('button', { name: 'Open in Google Translate' }));
    expect(open.mock.calls.at(-1)?.[0]).toContain('translate.google.com');
  });

  it('has nothing to translate when the ad is in the app language', async () => {
    fakeApi({
      Me: () => ({ data: { me: user } }),
      Job: () => ({ data: { job: { ...ad, language: 'en' } } }),
    });
    await renderApp(<JobDetails id="7" />);
    expect(await screen.findByText('We build data pipelines.')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Translate' })).toBeNull();
  });
});
