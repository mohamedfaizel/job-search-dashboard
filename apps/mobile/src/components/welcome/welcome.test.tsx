import type { ApiKey } from '@jobsearch/data';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { getDocumentAsync } from 'expo-document-picker';
import { router } from 'expo-router';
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
const me = { ...user, aiProvider: 'GEMINI', onboarded: false };

function setup(over: Parameters<typeof fakeApi>[0] = {}) {
  return fakeApi({
    Me: () => ({ data: { me } }),
    MyApiKeys: () => ({ data: { myApiKeys: [] } }),
    MyProfile: () => ({ data: { myProfile: profile({ resumeFileName: null }) } }),
    UpdateProfile: (vars) => ({
      data: { updateProfile: { ...profile(), ...(vars.input as object) } },
    }),
    FinishOnboarding: () => ({ data: { finishOnboarding: { ...me, onboarded: true } } }),
    ...over,
  });
}

describe('Phone set-up', () => {
  it('needs a resume first, then the gold details, then allows skipping the AI key', async () => {
    jest.mocked(getDocumentAsync).mockResolvedValue({
      canceled: false,
      assets: [{ uri: 'file:///cv.pdf', name: 'cv.pdf', mimeType: 'application/pdf' }],
    } as never);
    const calls = setup();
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
    expect(await screen.findByText('Welcome, Ada! Set up your account')).toBeOnTheScreen();
    expect(screen.getByLabelText('Step 1 of 3')).toBeOnTheScreen();
    // No resume yet: Next waits for one.
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
    await fireEvent.press(screen.getByRole('button', { name: 'Upload resume' }));
    expect(await screen.findByText('Your resume: new.pdf')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Next' }));

    // Details: phone, address and work permit are empty, so Next waits.
    expect(await screen.findByText('Check my details')).toBeOnTheScreen();
    expect(screen.getByText('3 gold boxes left')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText('Phone'), '+49 151 1');
    await fireEvent.changeText(screen.getByLabelText('Address'), 'Berlin');
    await fireEvent.changeText(screen.getByLabelText('Work permit'), 'EU citizen');
    expect(screen.queryByText(/gold boxes? left/)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Next' }));
    const update = await waitFor(() => {
      const found = calls.find((c) => c.operation === 'UpdateProfile');
      expect(found).toBeDefined();
      return found;
    });
    expect(update?.variables.input).toMatchObject({
      phone: '+49 151 1',
      address: 'Berlin',
      workPermit: 'EU citizen',
      languages: ['German A2'],
      targetRoles: ['Data Engineer'],
    });

    // AI key: Gemini first; no key yet, so the button skips.
    expect(await screen.findByText('Add your AI key')).toBeOnTheScreen();
    expect(screen.getByText('Gemini')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(await screen.findByText('Check my details')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Next' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Skip for now' }));
    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/');
    });
  });

  it('opens my jobs once an AI key is saved, and shows a failed finish', async () => {
    setup({
      MyApiKeys: () => ({ data: { myApiKeys: [key('GEMINI')] } }),
      MyProfile: () => ({
        data: {
          myProfile: profile({ phone: '1', address: 'Berlin', workPermit: 'EU citizen' }),
        },
      }),
      FinishOnboarding: () => ({ errors: [{ message: 'Try again.' }] }),
    });
    await renderApp(<WelcomeScreen />);
    expect(await screen.findByText('Your resume: cv.pdf')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Next' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Next' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Open my jobs' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Try again/);
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('goes back from details to the resume step', async () => {
    setup({ MyProfile: () => ({ data: { myProfile: profile() } }) });
    await renderApp(<WelcomeScreen />);
    expect(await screen.findByText('Your resume: cv.pdf')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Next' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Back' }));
    expect(await screen.findByText('Upload your resume')).toBeOnTheScreen();
  });
});
