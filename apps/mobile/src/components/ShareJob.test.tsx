import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { fakeApi, user } from '../test/fakeApi';
import { renderApp } from '../test/render';
import { linkIn, ShareJob } from './ShareJob';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

afterEach(() => {
  jest.restoreAllMocks();
  jest.mocked(router.push).mockClear();
});

const draft = {
  title: 'Data Engineer',
  companyName: 'Example GmbH',
  url: 'https://careers.example.com/1',
  city: 'Berlin',
  countryCode: 'DE',
  workplace: null,
  description: 'Build pipelines.',
  via: 'JOB_INFO',
};

describe('ShareJob', () => {
  it('finds the link in shared text', () => {
    expect(linkIn(null, 'Look at this job: https://x.example/1 cool')).toBe('https://x.example/1');
    expect(linkIn('https://y.example', 'x')).toBe('https://y.example');
    expect(linkIn(null, 'no link')).toBeNull();
  });

  it('reads the shared link, saves the job, and can undo it', async () => {
    const calls = fakeApi({
      Me: () => ({ data: { me: user } }),
      ReadJobPage: () => ({ data: { readJobPage: draft } }),
      CreateJob: () => ({
        data: {
          createJob: {
            id: 'job-1',
            title: 'Data Engineer',
            company: { id: 1, name: 'Example GmbH', logoUrl: null },
          },
        },
      }),
      UndoAddJob: () => ({ data: { undoAddJob: true } }),
    });
    const done = jest.fn();
    await renderApp(<ShareJob url="https://careers.example.com/1" text={null} onDone={done} />);

    expect(await screen.findByText('Saved “Data Engineer” at Example GmbH.')).toBeTruthy();
    expect(calls.find((c) => c.operation === 'CreateJob')?.variables).toEqual({
      input: {
        title: 'Data Engineer',
        companyName: 'Example GmbH',
        url: 'https://careers.example.com/1',
        city: 'Berlin',
        countryCode: 'DE',
        description: 'Build pipelines.',
      },
    });

    await fireEvent.press(screen.getByRole('button', { name: 'Open job' }));
    expect(router.push).toHaveBeenCalledWith('/job/job-1');
    await fireEvent.press(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByText('Taken off your list again.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
    expect(done).toHaveBeenCalled();
  });

  it('says why a blocked site cannot be read, and when there is no link', async () => {
    fakeApi({
      Me: () => ({ data: { me: user } }),
      ReadJobPage: () => ({
        errors: [{ message: 'blocked', extensions: { apiCode: 'BLOCKED_SITE' } }],
      }),
    });
    await renderApp(
      <ShareJob url={null} text="https://www.linkedin.com/jobs/view/1" onDone={jest.fn()} />,
    );
    expect(
      await screen.findByText("This job site doesn't allow apps to read its pages."),
    ).toBeTruthy();
  });

  it('says when nothing shared is a link', async () => {
    fakeApi({ Me: () => ({ data: { me: user } }) });
    await renderApp(<ShareJob url={null} text="hello" onDone={jest.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('No job link in what you shared.')).toBeTruthy();
    });
  });
});
