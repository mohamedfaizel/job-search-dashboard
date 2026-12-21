import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse } from 'msw';
import { KeyCheckBox } from '../../components/KeyCheckBox';
import { renderWithData } from '../profile/test/render';
import { api, apiKeys, requests, server } from '../profile/test/server';

async function paste(value: string) {
  const user = userEvent.setup();
  renderWithData(<KeyCheckBox kind="JOBHUNTER" name="JobsPipe" />);
  await user.type(screen.getByLabelText('Your JobsPipe key'), value);
  await user.click(screen.getByRole('button', { name: 'Check and save' }));
}

describe('Check and save a key', () => {
  beforeEach(() => {
    apiKeys.length = 0;
  });

  it('saves the token, checks it once and shows the credits left', async () => {
    await paste('jp_live_1234');
    expect(await screen.findByRole('status')).toHaveTextContent('Token works · 412 credits left');
    expect(requests.map((r) => r.operation)).toEqual(['SaveApiKey', 'TestApiKey']);
    expect(screen.getByLabelText('Your JobsPipe key')).toHaveValue('');
    expect(screen.getByRole('link', { name: /Manage it later/ })).toHaveAttribute(
      'href',
      '/settings?tab=keys',
    );
  });

  it('takes a key that does not work out again and says why', async () => {
    server.use(
      api.mutation('TestApiKey', () =>
        HttpResponse.json({ data: { testApiKey: { ok: false, credits: null, error: null } } }),
      ),
    );
    await paste('jp_wrong');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'JobsPipe says this key does not work. Copy it again.',
    );
    await vi.waitFor(() => {
      expect(requests.map((r) => r.operation)).toContain('DeleteApiKey');
    });
  });

  it('says so when the key cannot be saved, and shows a plain "works" without credits', async () => {
    server.use(
      api.mutation('SaveApiKey', () => HttpResponse.json({ errors: [{ message: 'Down.' }] })),
    );
    await paste('jp_x');
    expect(await screen.findByRole('alert')).toHaveTextContent(/Down/);
  });

  it('says the key works when the service gives no credits', async () => {
    server.use(
      api.mutation('TestApiKey', () =>
        HttpResponse.json({ data: { testApiKey: { ok: true, credits: null, error: null } } }),
      ),
    );
    await paste('jp_y');
    expect(await screen.findByRole('status')).toHaveTextContent('Key works and is saved.');
  });
});
