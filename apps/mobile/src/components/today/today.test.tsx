import type { ApplyQueueItem, KitRun } from '@jobsearch/data';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Linking } from 'react-native';
import { fakeApi } from '../../test/fakeApi';
import { fakeFiles } from '../../test/fakeFileSystem';
import { renderApp } from '../../test/render';
import { ApplyQueueCard, reasonKey, WRITE_ALL } from './ApplyQueueCard';
import { OneClickCard } from './OneClickCard';

/** Both Quick panel cards at once, as the old Today tab showed them. */
function TodayScreen() {
  return (
    <>
      <OneClickCard />
      <ApplyQueueCard />
    </>
  );
}

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(() => Promise.resolve(true)) }));

afterEach(() => {
  jest.restoreAllMocks();
  jest.mocked(router.push).mockClear();
});

const chromeJob = {
  ref: 'js-1',
  jobId: '11',
  url: 'https://board.example/11',
  title: 'Werkstudent Data',
  company: 'Zalando',
};

function item(over: Partial<ApplyQueueItem> & Pick<ApplyQueueItem, 'jobId' | 'title'>) {
  return {
    company: 'Acme',
    url: null,
    ready: false,
    addedAt: '2026-12-10T08:00:00.000Z',
    number: 1,
    postingStatus: 'active',
    applicationStatus: 'NONE',
    ...over,
  } satisfies ApplyQueueItem;
}

const QUEUE = [
  item({ jobId: '1', title: 'Data Engineer', number: 1, ready: true, url: 'https://ad.example/1' }),
  item({ jobId: '2', title: 'Analyst', number: 2 }),
];

function kitRun(over: Partial<KitRun> = {}): KitRun {
  return {
    running: false,
    total: 1,
    done: 1,
    written: 0,
    failed: 1,
    reason: null,
    startedAt: '2026-12-12T08:00:00.000Z',
    ...over,
  };
}

/** The Today tab's usual answers: nothing to click, the queue above, no kits run yet. */
function today(over: Parameters<typeof fakeApi>[0] = {}) {
  return fakeApi({
    ChromeJobs: () => ({ data: { chromeJobs: { total: 0, batch: [] } } }),
    ApplyQueue: () => ({ data: { myApplyQueue: QUEUE } }),
    KitRun: () => ({ data: { kitRun: null } }),
    ApplyQueuePrompt: () => ({
      data: { applyQueuePrompt: { prompt: 'Write kits for 2', jobIds: ['2'], waiting: 1 } },
    }),
    ...over,
  });
}

describe('reasonKey', () => {
  it('keeps the reasons it knows and calls the rest OTHER', () => {
    expect(reasonKey('NO_KEY')).toBe('NO_KEY');
    expect(reasonKey('SOMETHING_NEW')).toBe('OTHER');
  });
});

describe('One click', () => {
  it('stays away when no job needs a click', async () => {
    today();
    await renderApp(<TodayScreen />);
    expect(await screen.findByText('Apply queue (2)')).toBeOnTheScreen();
    expect(screen.queryByText(/need one click/)).not.toBeOnTheScreen();
  });

  it('opens the ad, removes a job and adds a skip rule', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const calls = today({
      ChromeJobs: () => ({
        data: { chromeJobs: { total: 3, batch: [chromeJob] } },
      }),
      DeleteJobs: () => ({ data: { deleteJobs: 1 } }),
      SkipRules: () => ({ data: { skipRules: { words: ['senior'], skipGerman: true } } }),
      SetSkipRules: () => ({
        data: { setSkipRules: { words: ['senior', 'werkstudent'], skipGerman: true } },
      }),
    });
    await renderApp(<TodayScreen />);
    expect(await screen.findByText('Jobs that need one click (3)')).toBeOnTheScreen();
    expect(screen.getByText('2 more after these')).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Get it now' }));
    expect(open).toHaveBeenCalledWith('https://board.example/11');

    await fireEvent.press(
      screen.getByRole('button', { name: 'Remove Werkstudent Data. It won’t come back.' }),
    );
    expect(await screen.findByText('Removed “Werkstudent Data”.')).toBeOnTheScreen();
    expect(calls).toContainEqual({ operation: 'DeleteJobs', variables: { ids: ['11'] } });

    await fireEvent.changeText(screen.getByLabelText('Skip titles with'), ' werkstudent ');
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Add rule' })).toBeEnabled();
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Add rule' }));
    expect(
      await screen.findByText('Added. Titles with “werkstudent” are skipped from now on.'),
    ).toBeOnTheScreen();
    expect(calls).toContainEqual({
      operation: 'SetSkipRules',
      variables: { input: { words: ['senior', 'werkstudent'], skipGerman: true } },
    });

    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByText(/Added\. Titles/)).not.toBeOnTheScreen();
  });

  it('opens the skip box from Skip title and closes it again', async () => {
    const calls = today({
      ChromeJobs: () => ({ data: { chromeJobs: { total: 1, batch: [chromeJob] } } }),
      SkipRules: () => ({ data: { skipRules: { words: [], skipGerman: false } } }),
      SetSkipRules: () => ({
        data: { setSkipRules: { words: ['intern'], skipGerman: false } },
      }),
    });
    await renderApp(<TodayScreen />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Skip title' }));
    expect(
      screen.getByText('Alert jobs with this word in the title are skipped from now on.'),
    ).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText('Skip titles with'), 'intern');
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Add rule' })).toBeEnabled();
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Add rule' }));
    expect(await screen.findByText(/Titles with “intern” are skipped/)).toBeOnTheScreen();
    expect(calls).toContainEqual({
      operation: 'SetSkipRules',
      variables: { input: { words: ['intern'], skipGerman: false } },
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Skip title' }));
    expect(screen.queryByLabelText('Skip titles with')).not.toBeOnTheScreen();
    expect(screen.queryByText(/Titles with “intern”/)).not.toBeOnTheScreen();
  });

  it('shows the error when a rule could not be saved', async () => {
    today({
      ChromeJobs: () => ({ data: { chromeJobs: { total: 1, batch: [chromeJob] } } }),
      DeleteJobs: () => ({ data: { deleteJobs: 1 } }),
      SkipRules: () => ({ data: { skipRules: { words: [], skipGerman: false } } }),
      SetSkipRules: () => ({ errors: [{ message: 'Too many words.' }] }),
    });
    await renderApp(<TodayScreen />);
    await fireEvent.press(
      await screen.findByRole('button', { name: 'Remove Werkstudent Data. It won’t come back.' }),
    );
    await fireEvent.changeText(await screen.findByLabelText('Skip titles with'), 'werkstudent');
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Add rule' })).toBeEnabled();
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Add rule' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Too many words/);
  });

  it('shows the error when the jobs could not load', async () => {
    today({ ChromeJobs: () => ({ errors: [{ message: 'Server is down.' }] }) });
    await renderApp(<TodayScreen />);
    expect(await screen.findByText(/Server is down/)).toBeOnTheScreen();
  });
});

describe('Apply queue', () => {
  it('lists the jobs in order with their kit state, and opens one', async () => {
    today();
    await renderApp(<TodayScreen />);
    expect(await screen.findByText('1. Data Engineer · Acme')).toBeOnTheScreen();
    expect(screen.getByText('Kit ready')).toBeOnTheScreen();
    expect(screen.getByText('No kit yet')).toBeOnTheScreen();
    // No move arrows: the number is the order the jobs were added.
    expect(screen.queryByRole('button', { name: 'Move Data Engineer up' })).not.toBeOnTheScreen();
    // Only a job with a link has the job ad button.
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await fireEvent.press(
      screen.getByRole('button', { name: 'Open the job ad for Data Engineer' }),
    );
    expect(open).toHaveBeenCalledWith('https://ad.example/1');
    expect(
      screen.queryByRole('button', { name: 'Open the job ad for Analyst' }),
    ).not.toBeOnTheScreen();
    await fireEvent.press(screen.getByText('2. Analyst · Acme'));
    expect(router.push).toHaveBeenCalledWith('/job/2?tab=kit');
  });

  it('downloads a ready job’s CV and cover letter, each with its own button', async () => {
    fakeFiles.clear();
    const calls = today();
    await renderApp(<TodayScreen />);
    expect(
      await screen.findByRole('button', { name: 'Download the CV for Analyst' }),
    ).toBeDisabled();
    await fireEvent.press(
      screen.getByRole('button', { name: 'Download the CV for Data Engineer' }),
    );
    expect(await screen.findByText('PDFs saved in your downloads folder.')).toBeOnTheScreen();
    await fireEvent.press(
      screen.getByRole('button', { name: 'Download the cover letter for Data Engineer' }),
    );
    await waitFor(() => {
      expect(calls.filter((c) => c.operation === 'GET')).toHaveLength(2);
    });
    expect(fakeFiles.has('content://downloads/cover-letter.pdf')).toBe(true);

    jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('', { status: 500 }));
    await fireEvent.press(
      screen.getByRole('button', { name: 'Download the CV for Data Engineer' }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(/Could not download the PDFs/);
  });

  it('says when the queue is empty', async () => {
    today({ ApplyQueue: () => ({ data: { myApplyQueue: [] } }) });
    await renderApp(<TodayScreen />);
    expect(await screen.findByText(/Your Apply queue is empty/)).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Write all kits' })).not.toBeOnTheScreen();
  });

  it('marks a job Applied, hides or removes it, and Undo puts it back', async () => {
    const calls = today({
      UpdateJobStatus: () => ({
        data: { updateJobStatus: { id: '1', applicationStatus: 'APPLIED' } },
      }),
      HideJob: () => ({ data: { hideJob: true } }),
      UnhideJob: () => ({ data: { unhideJob: true } }),
      AddToApplyQueue: () => ({ data: { addToApplyQueue: QUEUE } }),
      RemoveFromApplyQueue: () => ({ data: { removeFromApplyQueue: [QUEUE[0]] } }),
    });
    await renderApp(<TodayScreen />);

    await fireEvent.press(
      await screen.findByRole('button', { name: 'Mark Data Engineer Applied' }),
    );
    expect(await screen.findByText('“Data Engineer” marked Applied')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => {
      expect(calls).toContainEqual({
        operation: 'AddToApplyQueue',
        variables: { jobIds: ['1'] },
      });
    });
    expect(calls).toContainEqual({
      operation: 'UpdateJobStatus',
      variables: { id: '1', status: 'NONE' },
    });

    await fireEvent.press(screen.getByRole('button', { name: 'Hide Analyst' }));
    expect(await screen.findByText('“Analyst” hidden')).toBeOnTheScreen();
    await fireEvent.press(
      screen.getByRole('button', { name: 'Remove Analyst from the Apply queue' }),
    );
    expect(await screen.findByText('“Analyst” taken out of the queue')).toBeOnTheScreen();
    await waitFor(() => {
      expect(calls).toContainEqual({
        operation: 'RemoveFromApplyQueue',
        variables: { jobIds: ['2'] },
      });
    });
    expect(calls).toContainEqual({ operation: 'HideJob', variables: { id: '2' } });
  });

  it('writes all kits with your key and shows why none were written', async () => {
    const calls = today({
      WriteApplyQueueKits: () => ({
        data: { writeApplyQueueKits: kitRun({ reason: 'NO_KEY' }) },
      }),
    });
    await renderApp(<TodayScreen />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Write all kits' }));
    expect(
      await screen.findByText('No Claude, OpenAI, Gemini or Amazon Nova key saved yet.'),
    ).toBeOnTheScreen();
    expect(calls).toContainEqual({
      operation: 'WriteApplyQueueKits',
      variables: { input: { ...WRITE_ALL } },
    });
  });

  it('shows the progress of a running kits run', async () => {
    today({
      KitRun: () => ({ data: { kitRun: kitRun({ running: true, total: 3, done: 1 }) } }),
    });
    await renderApp(<TodayScreen />);
    expect(await screen.findByRole('button', { name: 'Writing 1 of 3…' })).toBeDisabled();
  });

  it('saves the answer from your AI chat', async () => {
    const calls = today({
      SaveApplyQueueReply: () => ({ data: { saveApplyQueueReply: QUEUE } }),
    });
    await renderApp(<TodayScreen />);
    expect(
      await screen.findByText(
        'Copy this prompt for 1 job into your AI chat. Then paste the answer below.',
      ),
    ).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText('Paste the AI answer here'), ' kits ');
    await fireEvent.press(screen.getByRole('button', { name: 'Save answer' }));
    await waitFor(() => {
      expect(calls).toContainEqual({
        operation: 'SaveApplyQueueReply',
        variables: { text: 'kits' },
      });
    });
    await waitFor(() => {
      expect(screen.getByLabelText('Paste the AI answer here')).toHaveDisplayValue('');
    });
  });

  it('shows the error when the answer could not be saved', async () => {
    today({
      SaveApplyQueueReply: () => ({ errors: [{ message: 'No kit found in the answer.' }] }),
    });
    await renderApp(<TodayScreen />);
    await fireEvent.changeText(await screen.findByLabelText('Paste the AI answer here'), 'x');
    await fireEvent.press(screen.getByRole('button', { name: 'Save answer' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/No kit found/);
  });
});
