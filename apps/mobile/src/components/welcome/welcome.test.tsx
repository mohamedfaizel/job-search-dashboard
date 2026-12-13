import type { ApiKey } from '@jobsearch/data';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { getDocumentAsync } from 'expo-document-picker';
import { router } from 'expo-router';
import { Linking } from 'react-native';
import { fakeApi, profile, user } from '../../test/fakeApi';
import { renderApp } from '../../test/render';
import { WelcomeScreen } from './WelcomeScreen';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn() } }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(() => Promise.resolve(true)) }));
jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));

/** The address a request goes to, whether given as text, URL or Request. */
function hrefOf(input: string | URL | Request): string {
  if (typeof input === 'string') return input;
  return input instanceof URL ? input.href : input.url;
}

afterEach(() => {
  jest.restoreAllMocks();
  jest.mocked(router.replace).mockClear();
});

const key = (kind: ApiKey['kind']): ApiKey => ({
  kind,
  last4: 'abcd',
  model: null,
  credits: null,
  updatedAt: '2026-12-01T08:00:00.000Z',
});
const me = { ...user, aiProvider: 'ANTHROPIC', onboarded: false };

function welcome(over: Parameters<typeof fakeApi>[0] = {}) {
  return fakeApi({
    Me: () => ({ data: { me } }),
    MyApiKeys: () => ({ data: { myApiKeys: [] } }),
    MyPoolKey: () => ({ data: { myPoolKey: null } }),
    MyProfile: () => ({ data: { myProfile: profile({ resumeFileName: null }) } }),
    FinishOnboarding: () => ({ data: { finishOnboarding: { ...me, onboarded: true } } }),
    ...over,
  });
}

describe('WelcomeScreen', () => {
  it('walks through the steps, skipping what is missing, and finishes', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const calls = welcome();
    await renderApp(<WelcomeScreen />);
    expect(await screen.findByText('Welcome, Ada!')).toBeOnTheScreen();
    expect(screen.getByText('Step 1 of 4: Job data key')).toBeOnTheScreen();
    expect(await screen.findByText('JobsPipe')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('link', { name: 'Get your token here' }));
    expect(open).toHaveBeenCalledWith('https://jobspipe.dev');

    await fireEvent.press(screen.getByRole('button', { name: 'Skip for now' }));
    expect(screen.getByText('Step 2 of 4: AI key')).toBeOnTheScreen();
    expect(await screen.findByText('Amazon Nova')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByText('Step 1 of 4: Job data key')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Skip for now' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Skip for now' }));
    expect(screen.getByText('Step 3 of 4: Your resume')).toBeOnTheScreen();
    expect(screen.getByText('No resume yet.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Skip for now' }));

    expect(screen.getByText('You are all set')).toBeOnTheScreen();
    expect(screen.getByText(/No job data key yet/)).toBeOnTheScreen();
    expect(screen.getByText(/No AI key yet/)).toBeOnTheScreen();
    expect(screen.getByText(/No resume yet: upload it/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Find my first jobs' }));
    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/find');
    });
    expect(calls.map((c) => c.operation)).toContain('FinishOnboarding');
  });

  it('says Next when a step is done, and ticks it at the end', async () => {
    welcome({
      MyApiKeys: () => ({ data: { myApiKeys: [key('JOBHUNTER'), key('ANTHROPIC')] } }),
      MyProfile: () => ({ data: { myProfile: profile() } }),
    });
    await renderApp(<WelcomeScreen />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Next' })).toBeOnTheScreen();
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Next' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Your resume: cv.pdf')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Job data key saved')).toBeOnTheScreen();
    expect(screen.getByText('AI key saved')).toBeOnTheScreen();
    expect(screen.getByText('Resume uploaded')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Go to my jobs' }));
    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/');
    });
  });

  it('counts a lent key from the pool, and remembers an upload', async () => {
    jest.mocked(getDocumentAsync).mockResolvedValue({
      canceled: false,
      assets: [{ uri: 'file:///cv.pdf', name: 'cv.pdf', mimeType: 'application/pdf' }],
    } as never);
    welcome({
      MyPoolKey: () => ({
        data: {
          myPoolKey: {
            state: 'APPROVED',
            limit: 500,
            used: 0,
            note: null,
            askAgainAt: null,
            poolEmpty: false,
          },
        },
      }),
    });
    const graphql = jest.mocked(globalThis.fetch).getMockImplementation()!;
    jest.mocked(globalThis.fetch).mockImplementation((url, init) =>
      hrefOf(url).includes('/profile/resume')
        ? Promise.resolve(
            new Response(JSON.stringify(profile({ resumeFileName: 'new.pdf' })), {
              headers: { 'Content-Type': 'application/json' },
            }),
          )
        : graphql(url, init),
    );
    await renderApp(<WelcomeScreen />);
    expect(
      await screen.findByText('Job data key set (from the pool, 500 credits)'),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Next' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Skip for now' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Upload resume' }));
    expect(await screen.findByText('Your resume: new.pdf')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Resume uploaded')).toBeOnTheScreen();
  });

  it('skips the whole setup, and shows a failed finish', async () => {
    welcome({ FinishOnboarding: () => ({ errors: [{ message: 'Try again.' }] }) });
    await renderApp(<WelcomeScreen />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Skip setup' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Skip setup' })).toBeEnabled();
    });
    expect(router.replace).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Skip for now' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Skip for now' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Skip for now' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Go to my jobs' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Try again/);
  });
});
