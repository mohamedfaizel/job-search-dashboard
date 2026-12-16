import { createQueryClient, DataProvider, GOOGLE_LOGIN_URL, makeStore } from '@jobsearch/data';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Intl } from '../test/intl';
import { location, router } from '../test/navigation';
import { AuthForm } from './AuthForm';
import type { AuthMode } from './AuthForm';

function renderForm(mode: AuthMode = 'log-in', locale: 'en' | 'de' = 'en') {
  render(
    <Intl locale={locale}>
      <DataProvider store={makeStore()} queryClient={createQueryClient()}>
        <AuthForm mode={mode} />
      </DataProvider>
    </Intl>,
  );
}

async function logIn(password: string) {
  const user = userEvent.setup();
  renderForm();
  await user.type(screen.getByLabelText('Email'), 'mohamed@example.com');
  await user.type(screen.getByLabelText('Password'), password);
  await user.click(screen.getByRole('button', { name: 'Log in' }));
  return user;
}

const boxes = () => screen.getAllByRole('textbox', { name: /^Code digit \d$/ });

describe('Log-in steps', () => {
  it('offers Sign in with Google, with the invite along', () => {
    location.search = new URLSearchParams({ invite: 'k7Q2' });
    renderForm('sign-up');
    expect(screen.getByRole('link', { name: 'Sign up with Google' })).toHaveAttribute(
      'href',
      `${GOOGLE_LOGIN_URL}?invite=k7Q2`,
    );
    expect(screen.getByText('or with email')).toBeVisible();
  });

  it('asks for the emailed code in 6 boxes, and a pasted code logs you in', async () => {
    await logIn('new device');
    expect(await screen.findByRole('heading', { name: 'Check your email' })).toBeVisible();
    expect(screen.getByText(/We sent a 6-digit code to mo…@example.com/)).toBeVisible();
    expect(boxes()).toHaveLength(6);
    expect(boxes()[0]).toHaveAttribute('inputmode', 'numeric');
    fireEvent.paste(boxes()[0]!, { clipboardData: { getData: () => '123 456' } });
    await vi.waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/jobs');
    });
  });

  it(
    'shows a wrong code, waits before Send again, and Change it goes back',
    { timeout: 10_000 },
    async () => {
      const user = await logIn('new device');
      await screen.findByRole('heading', { name: 'Check your email' });
      expect(screen.getByText('Send again in 0:02')).toBeVisible();
      for (const [index, box] of boxes().entries()) {
        await user.type(box, String(index + 1 === 6 ? 9 : index + 1));
      }
      expect(await screen.findByRole('alert')).toHaveTextContent('That code is not right');
      // The timer counts down to 0, then Send again works.
      await user.click(
        await screen.findByRole('button', { name: 'Send again' }, { timeout: 4000 }),
      );
      expect(await screen.findByText('Send again in 0:45')).toBeVisible();
      await user.click(screen.getByRole('button', { name: 'Change it' }));
      expect(screen.getByRole('button', { name: 'Log in' })).toBeVisible();
    },
  );

  it('after the email code, asks for the 2-step code, and takes a backup code', async () => {
    const user = await logIn('new device 2fa');
    await screen.findByRole('heading', { name: 'Check your email' });
    fireEvent.paste(boxes()[0]!, { clipboardData: { getData: () => '123456' } });
    expect(await screen.findByRole('heading', { name: '2-step login' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Use a backup code' }));
    await user.type(screen.getByLabelText('Backup code'), 'abcd-efgh');
    await user.click(screen.getByRole('button', { name: 'Confirm' }));
    await vi.waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/jobs');
    });
  });

  it('can switch back to the app code and go back to the form', async () => {
    const user = await logIn('app code');
    await screen.findByRole('heading', { name: '2-step login' });
    await user.click(screen.getByRole('button', { name: 'Use a backup code' }));
    await user.click(screen.getByRole('button', { name: 'Use the app code' }));
    expect(boxes()).toHaveLength(6);
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('button', { name: 'Log in' })).toBeVisible();
  });

  it('opens the 2-step step after Google (/login?step=TWO_STEP&ticket=…)', async () => {
    location.search = new URLSearchParams({ step: 'TWO_STEP', ticket: 't-two' });
    renderForm();
    expect(screen.getByRole('heading', { name: '2-step login' })).toBeVisible();
    fireEvent.paste(boxes()[0]!, { clipboardData: { getData: () => '123456' } });
    await vi.waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/jobs');
    });
  });

  it('ignores a step in the address it does not know', () => {
    location.search = new URLSearchParams({ step: 'DONE', ticket: 't' });
    renderForm();
    expect(screen.getByRole('button', { name: 'Log in' })).toBeVisible();
  });

  it('explains a Google error in your language', () => {
    location.search = new URLSearchParams({ google: 'GOOGLE_DENIED' });
    renderForm('log-in', 'de');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Du hast die Google-Anmeldung nicht erlaubt',
    );
  });

  it('shows a general Google error for an odd code', () => {
    location.search = new URLSearchParams({ google: '<script>' });
    renderForm();
    expect(screen.getByRole('alert')).toHaveTextContent('Signing in with Google did not work');
  });

  it('moves between the boxes with the arrows and Backspace', async () => {
    const user = await logIn('new device');
    await screen.findByRole('heading', { name: 'Check your email' });
    await user.type(boxes()[0]!, '1');
    expect(boxes()[1]).toHaveFocus();
    await user.keyboard('{ArrowLeft}');
    expect(boxes()[0]).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(boxes()[1]).toHaveFocus();
    await user.keyboard('{Backspace}');
    expect(boxes()[0]).toHaveFocus();
  });
});
