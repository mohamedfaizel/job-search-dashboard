import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { Linking, Share } from 'react-native';
import { done, fakeApi, user } from '../../test/fakeApi';
import { renderApp } from '../../test/render';
import { LoginForm } from '../LoginForm';
import { clock } from './CodeStep';
import { GoogleLoginReturn, isLoginState } from './GoogleLoginReturn';
import { TwoStepCard } from './TwoStepCard';

jest.mock('expo-router', () => ({ router: { replace: jest.fn() } }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(() => Promise.resolve(true)) }));

afterEach(() => {
  jest.restoreAllMocks();
  jest.mocked(router.replace).mockClear();
  jest.mocked(Clipboard.setStringAsync).mockClear();
});

const step = (next: string, ticket: string) => ({
  next,
  user: null,
  ticket,
  sentTo: next === 'EMAIL_CODE' ? 'ad…@example.com' : null,
  resendIn: next === 'EMAIL_CODE' ? 1 : null,
});
const wrong = { errors: [{ message: 'Wrong code', extensions: { apiCode: 'CODE_WRONG' } }] };

/** 123456 is right; the "both" ticket still needs the 2-step code after the email one. */
function api(first: ReturnType<typeof step>) {
  return fakeApi({
    Me: () => ({ data: { me: null } }),
    LogIn: () => ({ data: { logIn: first } }),
    ConfirmEmailCode: ({ ticket, code }) =>
      code !== '123456'
        ? wrong
        : {
            data: {
              confirmEmailCode: ticket === 'both' ? step('TWO_STEP', 'two') : done(),
            },
          },
    ConfirmTwoStepCode: ({ code }) =>
      code === '123456' || code === 'abcd-efgh' ? { data: { confirmTwoStepCode: done() } } : wrong,
    ResendEmailCode: () => ({
      data: { resendEmailCode: { ...step('EMAIL_CODE', 'x'), resendIn: 45 } },
    }),
  });
}

async function logIn() {
  await fireEvent.changeText(await screen.findByLabelText('Email'), 'ada@example.com');
  await fireEvent.changeText(screen.getByLabelText('Password'), 'secret123');
  await fireEvent.press(screen.getByRole('button', { name: 'Log in' }));
}

describe('Log-in steps on the phone', () => {
  it('asks for the emailed code in 6 boxes; a pasted code logs you in', async () => {
    const calls = api(step('EMAIL_CODE', 'mail'));
    await renderApp(<LoginForm />);
    await logIn();
    expect(await screen.findByText('Check your email')).toBeOnTheScreen();
    expect(screen.getByText(/We sent a 6-digit code to ad…@example.com/)).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText('Code digit 1'), '123 456');
    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/');
    });
    expect(calls).toContainEqual({
      operation: 'ConfirmEmailCode',
      variables: { ticket: 'mail', code: '123456' },
    });
  });

  it('types box by box, shows a wrong code, sends again and goes back', async () => {
    api(step('EMAIL_CODE', 'mail'));
    await renderApp(<LoginForm />);
    await logIn();
    await screen.findByText('Check your email');
    expect(screen.getByText('Send again in 0:01')).toBeOnTheScreen();
    for (const [index, digit] of ['1', '2', '3', '4', '5', '9'].entries()) {
      await fireEvent.changeText(screen.getByLabelText(`Code digit ${String(index + 1)}`), digit);
    }
    expect(
      await screen.findByText('That code is not right. Check it and try again.'),
    ).toBeOnTheScreen();
    // A box with a digit takes the new one; Backspace on an empty box is fine too.
    await fireEvent.changeText(screen.getByLabelText('Code digit 6'), '97');
    await fireEvent(screen.getByLabelText('Code digit 1'), 'keyPress', {
      nativeEvent: { key: 'Backspace' },
    });
    await fireEvent.press(
      await screen.findByRole('button', { name: 'Send again' }, { timeout: 3000 }),
    );
    expect(await screen.findByText('Send again in 0:45')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Wrong email? Change it' }));
    expect(screen.getByRole('button', { name: 'Log in' })).toBeOnTheScreen();
  });

  it('after the email code asks for the 2-step code, and takes a backup code', async () => {
    api(step('EMAIL_CODE', 'both'));
    await renderApp(<LoginForm />);
    await logIn();
    await screen.findByText('Check your email');
    await fireEvent.changeText(screen.getByLabelText('Code digit 1'), '123456');
    expect(await screen.findByText('2-step login')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Use a backup code' }));
    await fireEvent.changeText(screen.getByLabelText('Backup code'), ' abcd-efgh ');
    await fireEvent.press(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/');
    });
  });

  it('switches back to the app code, and Back returns to the form', async () => {
    api(step('TWO_STEP', 'two'));
    await renderApp(<LoginForm />);
    await logIn();
    await fireEvent.press(await screen.findByRole('button', { name: 'Use a backup code' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Use the app code' }));
    expect(screen.getByLabelText('Code digit 1')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('button', { name: 'Log in' })).toBeOnTheScreen();
  });

  it('opens Google in the browser for Sign in with Google', async () => {
    const calls = fakeApi({
      Me: () => ({ data: { me: null } }),
      GoogleLogInUrl: () => ({ data: { googleLogInUrl: { url: 'https://google.test/login' } } }),
    });
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await renderApp(<LoginForm />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Sign in with Google' }));
    await waitFor(() => {
      expect(open).toHaveBeenCalledWith('https://google.test/login');
    });
    expect(calls).toContainEqual({
      operation: 'GoogleLogInUrl',
      variables: { app: true, invite: null },
    });
  });

  it('says when Google could not be opened', async () => {
    fakeApi({
      Me: () => ({ data: { me: null } }),
      GoogleLogInUrl: () => ({
        errors: [{ message: 'x', extensions: { apiCode: 'GOOGLE_FAILED' } }],
      }),
    });
    await renderApp(<LoginForm />);
    await fireEvent.press(
      await screen.findByRole('button', { name: 'No account yet? Create one' }),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Sign up with Google' }));
    expect(
      await screen.findByText('Signing in with Google did not work. Please try again.'),
    ).toBeOnTheScreen();
  });

  it('shows 0:45 as a clock', () => {
    expect(clock(45)).toBe('0:45');
    expect(clock(61)).toBe('1:01');
  });
});

describe('Back from Sign in with Google', () => {
  it('knows a log-in from a Connect Google', () => {
    expect(isLoginState('app.login.~abc')).toBe(true);
    expect(isLoginState('login.x~abc')).toBe(true);
    expect(isLoginState('app.abc')).toBe(false);
    expect(isLoginState(undefined)).toBe(false);
  });

  it('logs you in and opens the tabs', async () => {
    const calls = fakeApi({
      Me: () => ({ data: { me: null } }),
      GoogleLogIn: () => ({ data: { googleLogIn: done() } }),
    });
    await renderApp(<GoogleLoginReturn code="c0de" state="app.login.~s" />);
    expect(screen.getByText('Signing you in with Google…')).toBeOnTheScreen();
    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/');
    });
    expect(calls.filter((call) => call.operation === 'GoogleLogIn')).toEqual([
      { operation: 'GoogleLogIn', variables: { code: 'c0de', state: 'app.login.~s' } },
    ]);
  });

  it('asks for the 2-step code when it is on', async () => {
    fakeApi({
      Me: () => ({ data: { me: null } }),
      GoogleLogIn: () => ({ data: { googleLogIn: step('TWO_STEP', 'two') } }),
      ConfirmTwoStepCode: () => ({ data: { confirmTwoStepCode: done(user) } }),
    });
    await renderApp(<GoogleLoginReturn code="c0de" state="app.login.~s" />);
    expect(await screen.findByText('2-step login')).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText('Code digit 1'), '123456');
    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/');
    });
  });

  it('says when you said no at Google, with a way back', async () => {
    fakeApi({ Me: () => ({ data: { me: null } }) });
    await renderApp(<GoogleLoginReturn error="access_denied" state="app.login.~s" />);
    expect(
      screen.getByText('You did not allow Google sign-in, so nothing happened.'),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Back to log in' }));
    expect(router.replace).toHaveBeenCalledWith('/login');
  });

  it('shows the error when the API says no', async () => {
    fakeApi({
      Me: () => ({ data: { me: null } }),
      GoogleLogIn: () => ({
        errors: [{ message: 'x', extensions: { apiCode: 'GOOGLE_UNVERIFIED' } }],
      }),
    });
    await renderApp(<GoogleLoginReturn code="c0de" state="login.~s" />);
    expect(await screen.findByText(/Google has not confirmed this email/)).toBeOnTheScreen();
  });
});

describe('2-step login on the Account screen', () => {
  function twoStepApi(on: boolean) {
    const state = { on };
    const calls = fakeApi({
      TwoStepStatus: () => ({
        data: {
          twoStepStatus: {
            on: state.on,
            since: state.on ? '2026-12-16T10:00:00.000Z' : null,
            backupLeft: state.on ? 10 : 0,
          },
        },
      }),
      StartTwoStep: () => ({
        data: {
          startTwoStep: { secret: 'JBSWY3DP', link: 'otpauth://totp/x', qrSvg: '<svg/>' },
        },
      }),
      ConfirmTwoStep: ({ code }) => {
        if (code !== '123456') return wrong;
        state.on = true;
        return { data: { confirmTwoStep: ['aaaa-1111', 'bbbb-2222'] } };
      },
      StopTwoStep: ({ code }) => {
        if (code !== '654321') return wrong;
        state.on = false;
        return { data: { stopTwoStep: true } };
      },
    });
    return calls;
  }

  it('turns on with the authenticator app, and shows the backup codes once', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const share = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    twoStepApi(false);
    await renderApp(<TwoStepCard />);
    expect(await screen.findByText('Off: your password is enough to log in.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Turn on' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Open authenticator app' }));
    expect(open).toHaveBeenCalledWith('otpauth://totp/x');
    await fireEvent.press(screen.getByRole('button', { name: 'Copy key' }));
    expect(Clipboard.setStringAsync).toHaveBeenCalledWith('JBSWY3DP');
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText('Code 1'), '111111');
    await fireEvent.press(screen.getByRole('button', { name: 'Turn on 2-step login' }));
    expect(await screen.findByText(/That code is not right/)).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText('Code 1'), '123456');
    await fireEvent.press(screen.getByRole('button', { name: 'Turn on 2-step login' }));
    expect(await screen.findByText('Your backup codes')).toBeOnTheScreen();
    expect(screen.getByText('aaaa-1111\nbbbb-2222')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Copy codes' }));
    expect(Clipboard.setStringAsync).toHaveBeenLastCalledWith('aaaa-1111\nbbbb-2222');
    await fireEvent.press(screen.getByRole('button', { name: 'Share codes' }));
    expect(share).toHaveBeenCalledWith({ message: 'aaaa-1111\nbbbb-2222' });
    await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
    expect(await screen.findByText(/On since .*10 backup codes left/)).toBeOnTheScreen();
  });

  it('cancels the set-up', async () => {
    twoStepApi(false);
    await renderApp(<TwoStepCard />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Turn on' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Cancel' }));
    expect(screen.queryByText('JBSWY3DP')).toBeNull();
  });

  it('turns off only with a code', async () => {
    twoStepApi(true);
    await renderApp(<TwoStepCard />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Turn off' }));
    await fireEvent.changeText(screen.getByLabelText('Code'), '000000');
    await fireEvent.press(screen.getAllByRole('button', { name: 'Turn off' }).at(-1)!);
    expect(await screen.findByText(/That code is not right/)).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText('Code'), '654321');
    await fireEvent.press(screen.getAllByRole('button', { name: 'Turn off' }).at(-1)!);
    expect(await screen.findByText('Off: your password is enough to log in.')).toBeOnTheScreen();
  });
});
