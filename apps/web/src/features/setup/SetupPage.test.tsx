import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse } from 'msw';
import { router } from '../../test/navigation';
import { renderWithData } from '../profile/test/render';
import { api, apiKeys, me, PROFILE, requests, server } from '../profile/test/server';
import { SetupPage } from './SetupPage';

const pdf = (name: string, bytes = 10) =>
  new File(['x'.repeat(bytes)], name, { type: 'application/pdf' });

/** Your saved profile in this test, as the server answers it. */
function profileIs(over: Partial<typeof PROFILE>) {
  server.use(
    api.query('MyProfile', () =>
      HttpResponse.json({ data: { myProfile: { ...PROFILE, ...over } } }),
    ),
  );
}

async function renderSetup() {
  const user = userEvent.setup({ applyAccept: false });
  renderWithData(<SetupPage />);
  await screen.findByRole('heading', { name: 'Set up your account' });
  return user;
}

const stepNow = () => {
  const now = screen.getByRole('list', { name: 'Set-up steps' }).querySelector('[aria-current]');
  if (!now) throw new Error('no current step');
  return now;
};

describe('Set-up after sign-up', () => {
  beforeEach(() => {
    apiKeys.length = 0;
    me.aiProvider = 'GEMINI';
    localStorage.clear();
  });

  it('needs the resume, then the gold details, then saves an AI key and opens My Jobs', async () => {
    profileIs({ resumeFileName: null, resumeText: '' });
    const user = await renderSetup();
    expect(stepNow()).toHaveTextContent('Resume');
    const next = screen.getByRole('button', { name: 'Next ›' });
    expect(next).toBeDisabled();

    // Too big: never sent.
    await user.upload(screen.getByLabelText(/Choose file/), pdf('huge.pdf', 5 * 1024 * 1024 + 1));
    expect(screen.getByRole('alert')).toHaveTextContent('This file is bigger than 5 MB.');
    await user.upload(screen.getByLabelText(/Choose file/), pdf('cv.pdf'));
    expect(await screen.findByText('new cv.pdf')).toBeInTheDocument();
    // The language of the resume can be set right here.
    await user.selectOptions(screen.getByRole('combobox', { name: 'Language' }), 'de');
    await waitFor(() => {
      expect(requests.at(-1)).toMatchObject({
        operation: 'UpdateProfile',
        variables: { input: { resumeLanguage: 'de' } },
      });
    });
    await user.click(screen.getByRole('button', { name: 'Next ›' }));

    // Details: the resume had no name, so first and last name are gold.
    expect(stepNow()).toHaveTextContent('Details');
    expect(screen.getByText('2 gold boxes left')).toBeInTheDocument();
    const first = screen.getByLabelText('First name');
    expect(first).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Phone')).not.toHaveAttribute('aria-invalid');
    expect(screen.getByRole('button', { name: 'Next ›' })).toBeDisabled();
    await user.type(first, 'Ada');
    await user.type(screen.getByLabelText('Last name'), 'Lovelace');
    await user.clear(screen.getByLabelText('Phone'));
    await user.type(screen.getByLabelText('Phone'), '+49 151 1');
    expect(screen.queryByText(/gold boxes? left/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next ›' }));
    await waitFor(() => {
      expect(stepNow()).toHaveTextContent('AI key');
    });
    expect(requests.filter((r) => r.operation === 'UpdateProfile').at(-1)?.variables).toMatchObject(
      { input: { firstName: 'Ada', lastName: 'Lovelace', phone: '+49 151 1' } },
    );

    // AI key: Gemini first. Back and forth keeps you in the flow.
    await user.click(screen.getByRole('button', { name: '‹ Back' }));
    expect(stepNow()).toHaveTextContent('Details');
    await user.click(screen.getByRole('button', { name: 'Next ›' }));
    await waitFor(() => {
      expect(stepNow()).toHaveTextContent('AI key');
    });
    expect(screen.getByRole('combobox', { name: 'AI' })).toHaveValue('GEMINI');
    expect(screen.getByRole('link', { name: /Get my Gemini key/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open My Jobs ›' })).toBeDisabled();
    await user.selectOptions(screen.getByRole('combobox', { name: 'AI' }), 'ANTHROPIC');
    await user.type(screen.getByLabelText('Your Claude key'), 'sk-ant-1234');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(/Claude key saved \(••••1234\)/)).toBeInTheDocument();
    await waitFor(() => {
      expect(requests.map((r) => r.operation)).toContain('SetAiProvider');
    });
    expect(screen.queryByRole('button', { name: 'Skip for now' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Open My Jobs ›' }));
    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/jobs');
    });
    expect(requests.map((r) => r.operation)).toContain('FinishOnboarding');
  });

  it('goes on where you left: straight to the AI key, which you can skip', async () => {
    profileIs({ firstName: 'Ada', lastName: 'Lovelace' });
    const user = await renderSetup();
    expect(stepNow()).toHaveTextContent('AI key');
    await user.click(screen.getByRole('button', { name: 'Skip for now' }));
    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/jobs');
    });
  });

  it('says why the finish failed, and lets you drop a file', async () => {
    server.use(
      api.mutation('FinishOnboarding', () =>
        HttpResponse.json({ errors: [{ message: 'Try again.' }] }),
      ),
    );
    profileIs({ resumeFileName: null, resumeText: '' });
    await renderSetup();
    const box = screen.getByText('Drop your resume here, or').closest('label');
    if (!box) throw new Error('no drop box');
    fireEvent.dragOver(box);
    fireEvent.dragLeave(box);
    fireEvent.drop(box, { dataTransfer: { files: [pdf('cv.pdf')] } });
    expect(await screen.findByText('new cv.pdf')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Next ›' }));
    fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Ada' } });
    fireEvent.change(screen.getByLabelText('Last name'), { target: { value: 'King' } });
    fireEvent.click(screen.getByRole('button', { name: 'Next ›' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Skip for now' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Try again/);
  });
});
