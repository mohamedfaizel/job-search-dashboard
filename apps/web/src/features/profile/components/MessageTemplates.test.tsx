import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithData } from '../test/render';
import { messageTemplates, requests } from '../test/server';
import { MessageTemplates } from './MessageTemplates';

describe('Message templates', () => {
  it('saves my own words, then resets to the app wording, per language', async () => {
    const user = userEvent.setup();
    renderWithData(<MessageTemplates />);
    const connect = await screen.findByRole('textbox', { name: 'LinkedIn connection note' });
    expect(connect).not.toHaveValue('');
    expect(screen.getByText(/of 300 characters/)).toBeInTheDocument();

    await user.clear(connect);
    await user.type(connect, 'Hi there, I applied at your company');
    const box = connect.parentElement;
    if (!box) throw new Error('no box');
    await user.click(within(box).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(messageTemplates).toHaveLength(1);
    });
    expect(requests.at(-1)).toMatchObject({
      operation: 'SaveMessageTemplate',
      variables: { input: { kind: 'connect', language: 'en' } },
    });
    expect(await screen.findByText('Yours')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Reset' }));
    await waitFor(() => {
      expect(messageTemplates).toHaveLength(0);
    });

    // German has its own templates.
    await user.click(screen.getByRole('button', { name: 'German' }));
    expect(screen.getByRole('button', { name: 'German' })).toHaveAttribute('aria-pressed', 'true');
  });
});
