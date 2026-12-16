import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import * as Localization from 'expo-localization';
import { router } from 'expo-router';
import { done, fakeApi, user } from '../test/fakeApi';
import { renderApp } from '../test/render';
import { LoginForm } from './LoginForm';

jest.mock('expo-router', () => ({ router: { replace: jest.fn() } }));

afterEach(() => {
  jest.restoreAllMocks();
});

async function fillIn(email: string, password: string) {
  await fireEvent.changeText(await screen.findByLabelText('Email'), email);
  await fireEvent.changeText(screen.getByLabelText('Password'), password);
  await fireEvent.press(screen.getByRole('button', { name: 'Log in' }));
}

describe('LoginForm', () => {
  it('logs in with the website account and opens the jobs', async () => {
    const calls = fakeApi({
      Me: () => ({ data: { me: null } }),
      LogIn: () => ({ data: { logIn: done() } }),
    });
    await renderApp(<LoginForm />);
    expect(await screen.findByText('Log in to Job Search Hunter')).toBeOnTheScreen();
    expect(screen.queryByText(/api\.test|Server:/)).toBeNull();

    await fillIn(' ada@example.com ', 'secret123');

    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/');
    });
    expect(calls).toContainEqual({
      operation: 'LogIn',
      variables: { input: { email: 'ada@example.com', password: 'secret123' } },
    });
  });

  it('says the account was deleted when Account sent you here', async () => {
    fakeApi({ Me: () => ({ data: { me: null } }) });
    await renderApp(<LoginForm deleted />);
    expect(
      await screen.findByText('Your account and all its data were deleted.'),
    ).toBeOnTheScreen();
  });

  it('waits for both fields before it lets you log in', async () => {
    fakeApi({ Me: () => ({ data: { me: null } }) });
    await renderApp(<LoginForm />);
    await fireEvent.changeText(await screen.findByLabelText('Email'), 'ada@example.com');
    expect(screen.getByRole('button', { name: 'Log in' })).toBeDisabled();
  });

  it('says when the email or password is wrong', async () => {
    fakeApi({
      Me: () => ({ data: { me: null } }),
      LogIn: () => ({
        errors: [{ message: 'Wrong email or password', extensions: { apiCode: 'WRONG_LOGIN' } }],
      }),
    });
    await renderApp(<LoginForm />);
    await fillIn('ada@example.com', 'nope');
    expect(await screen.findByRole('alert')).toHaveTextContent('Wrong email or password.');
  });

  it('says in plain words when it can’t connect, and offers Try again', async () => {
    jest.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Network request failed'));
    await renderApp(<LoginForm />);
    await fillIn('ada@example.com', 'secret123');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(
      'Can’t connect right nowCheck your internet and try again in a minute.',
    );
    expect(alert).not.toHaveTextContent(/api\.test|pnpm|API/);
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeEnabled();
  });

  it('says it can’t connect in German too', async () => {
    jest
      .spyOn(Localization, 'getLocales')
      .mockReturnValue([{ languageCode: 'de' } as Localization.Locale]);
    jest.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Network request failed'));
    await renderApp(<LoginForm />);
    await fireEvent.changeText(await screen.findByLabelText('E-Mail'), 'ada@example.com');
    await fireEvent.changeText(screen.getByLabelText('Passwort'), 'secret123');
    await fireEvent.press(screen.getByRole('button', { name: 'Anmelden' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Gerade keine Verbindung/);
    expect(screen.getByRole('button', { name: 'Erneut versuchen' })).toBeOnTheScreen();
  });

  it('speaks German on a German phone', async () => {
    jest
      .spyOn(Localization, 'getLocales')
      .mockReturnValue([{ languageCode: 'de' } as Localization.Locale]);
    fakeApi({ Me: () => ({ data: { me: null } }) });
    await renderApp(<LoginForm />);
    expect(await screen.findByText('Bei Job Search Hunter anmelden')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Anmelden' })).toBeOnTheScreen();
  });
});

describe('LoginForm sign-up', () => {
  // The German tests above leave the phone language on German.
  beforeEach(() => {
    jest
      .spyOn(Localization, 'getLocales')
      .mockReturnValue([{ languageCode: 'en' } as Localization.Locale]);
  });

  it('makes a new account and goes on to the Welcome steps', async () => {
    const calls = fakeApi({
      Me: () => ({ data: { me: null } }),
      SignupState: () => ({ data: { signupState: 'OPEN' } }),
      SignUp: () => ({ data: { signUp: done({ ...user, onboarded: false }) } }),
    });
    await renderApp(<LoginForm />);
    await fireEvent.press(
      await screen.findByRole('button', { name: 'No account yet? Create one' }),
    );
    expect(screen.getByText('Create your Job Search Hunter account')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Create account' })).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText('Name'), ' Ada ');
    await fireEvent.changeText(screen.getByLabelText('Email'), 'ada@example.com');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'secret123');
    await fireEvent.press(screen.getByRole('button', { name: 'Create account' }));
    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/welcome');
    });
    expect(calls).toContainEqual({
      operation: 'SignUp',
      variables: {
        input: { name: 'Ada', email: 'ada@example.com', password: 'secret123', locale: 'en' },
      },
    });
  });

  it.each([
    ['CLOSED', /Sign-up is closed/],
    ['NEEDS_INVITE', /by invite only/],
  ])('says when sign-up is %s, and goes back to log in', async (state, text) => {
    fakeApi({
      Me: () => ({ data: { me: null } }),
      SignupState: () => ({ data: { signupState: state } }),
    });
    await renderApp(<LoginForm />);
    await fireEvent.press(
      await screen.findByRole('button', { name: 'No account yet? Create one' }),
    );
    expect(await screen.findByText(text)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Already have an account? Log in' }));
    expect(screen.getByRole('button', { name: 'Log in' })).toBeOnTheScreen();
    expect(screen.queryByText(text)).not.toBeOnTheScreen();
  });

  it('shows why the new account was refused', async () => {
    fakeApi({
      Me: () => ({ data: { me: null } }),
      SignupState: () => ({ data: { signupState: 'OPEN' } }),
      SignUp: () => ({ errors: [{ message: 'This email is already used.' }] }),
    });
    await renderApp(<LoginForm />);
    await fireEvent.press(
      await screen.findByRole('button', { name: 'No account yet? Create one' }),
    );
    await fireEvent.changeText(screen.getByLabelText('Name'), 'Ada');
    await fireEvent.changeText(screen.getByLabelText('Email'), 'ada@example.com');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'secret123');
    await fireEvent.press(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/already used/);
  });
});
