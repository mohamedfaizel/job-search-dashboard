import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse } from 'msw';
import { guideText } from '../../../test/tips';
import { renderWithData } from '../../profile/test/render';
import { api, requests, server } from '../../profile/test/server';
import { SettingsPage } from '../SettingsPage';
import { AccountSettings, AFTER_DELETE } from './AccountSettings';

function answers({ lastAdmin = false, deleteError = '' } = {}) {
  server.use(
    api.query('AmLastAdmin', () => HttpResponse.json({ data: { amLastAdmin: lastAdmin } })),
    api.query('MyData', () => HttpResponse.json({ data: { myData: '{"id":1}' } })),
    api.mutation('DeleteMyAccount', ({ variables }) => {
      requests.push({ operation: 'DeleteMyAccount', variables });
      if (deleteError) {
        return HttpResponse.json({
          data: null,
          errors: [{ message: 'Wrong email or password', extensions: { apiCode: deleteError } }],
        });
      }
      return HttpResponse.json({ data: { deleteMyAccount: true } });
    }),
  );
}

describe('Settings › Account', () => {
  it('is the fourth tab', async () => {
    answers();
    const user = userEvent.setup();
    renderWithData(<SettingsPage />);
    await user.click(screen.getByRole('tab', { name: 'Account' }));
    expect(await screen.findByRole('region', { name: 'Download my data' })).toBeVisible();
    expect(screen.getByRole('region', { name: 'Delete my account' })).toBeVisible();
  });

  it('downloads my-data.json', async () => {
    answers();
    const createUrl = vi.fn(() => 'blob:my-data');
    const revoke = vi.fn();
    Object.assign(URL, { createObjectURL: createUrl, revokeObjectURL: revoke });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const user = userEvent.setup();
    renderWithData(<AccountSettings goAway={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: 'Download my-data.json' }));

    await waitFor(() => {
      expect(click).toHaveBeenCalled();
    });
    const link = click.mock.contexts[0] as HTMLAnchorElement;
    expect(link.download).toBe('my-data.json');
    expect(revoke).toHaveBeenCalledWith('blob:my-data');
    click.mockRestore();
  });

  it('deletes only after the email and a password are typed, then leaves', async () => {
    answers();
    const goAway = vi.fn();
    const user = userEvent.setup();
    renderWithData(<AccountSettings goAway={goAway} />);

    await user.click(screen.getByRole('button', { name: 'Delete my account…' }));
    const dialog = screen.getByRole('dialog', { name: 'Delete your account for good?' });
    const go = within(dialog).getByRole('button', { name: 'Delete for good' });
    expect(within(dialog).getByText(/goes back to the pool/)).toBeVisible();
    expect(go).toBeDisabled();

    await user.type(within(dialog).getByLabelText('Type your email'), 'someone@else.com');
    await user.type(within(dialog).getByLabelText('Your password'), 'pw');
    expect(go).toBeDisabled();
    await user.clear(within(dialog).getByLabelText('Type your email'));
    await user.type(within(dialog).getByLabelText('Type your email'), 'ADA@example.com');
    await waitFor(() => {
      expect(go).toBeEnabled();
    });
    await user.click(go);

    await waitFor(() => {
      expect(goAway).toHaveBeenCalledWith(AFTER_DELETE);
    });
    expect(requests).toContainEqual({
      operation: 'DeleteMyAccount',
      variables: { input: { email: 'ADA@example.com', password: 'pw' } },
    });
  });

  it('shows a wrong password and stays', async () => {
    answers({ deleteError: 'WRONG_LOGIN' });
    const goAway = vi.fn();
    const user = userEvent.setup();
    renderWithData(<AccountSettings goAway={goAway} />);

    await user.click(screen.getByRole('button', { name: 'Delete my account…' }));
    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByLabelText('Type your email'), 'ada@example.com');
    await user.type(within(dialog).getByLabelText('Your password'), 'wrong');
    await waitFor(() => {
      expect(within(dialog).getByRole('button', { name: 'Delete for good' })).toBeEnabled();
    });
    await user.click(within(dialog).getByRole('button', { name: 'Delete for good' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Wrong email or password.');
    expect(goAway).not.toHaveBeenCalled();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('keeps the last admin: the button is grey and says why', async () => {
    answers({ lastAdmin: true });
    renderWithData(<AccountSettings goAway={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Delete my account…' })).toBeDisabled();
    });
    expect(screen.getByText(/Make someone else admin first/)).toBeVisible();
  });

  it('shows the people you keep and deletes them all after asking', async () => {
    answers();
    let contacts = 8;
    server.use(
      api.query('PeopleEnabled', () => HttpResponse.json({ data: { peopleEnabled: true } })),
      api.query('PeopleSummary', () =>
        HttpResponse.json({
          data: { peopleSummary: { contacts, jobs: 6, blocked: 1, hasData: contacts > 0 } },
        }),
      ),
      api.mutation('DeleteAllContacts', () => {
        requests.push({ operation: 'DeleteAllContacts', variables: {} });
        contacts = 0;
        return HttpResponse.json({ data: { deleteAllContacts: 8 } });
      }),
    );
    const user = userEvent.setup();
    renderWithData(<AccountSettings goAway={vi.fn()} />);

    const card = await screen.findByRole('region', { name: 'People you keep' });
    // Delete all and the "do not contact" list sit behind ⋯.
    await userEvent.click(
      within(card).getByRole('button', { name: 'Delete all, or unblock someone' }),
    );
    expect(card).toHaveTextContent('8 people on 6 jobs.');
    expect(guideText(within(card).getByRole('button', { name: 'People you keep' }))).toContain(
      '1 entry is on your "do not contact" list.',
    );

    // ✕ backs out of the question; nothing is deleted.
    await user.click(within(card).getByRole('button', { name: 'Delete all people' }));
    await user.click(within(card).getByRole('button', { name: 'Cancel' }));
    expect(card).not.toHaveTextContent('Delete all 8 people and their proof now?');

    await user.click(within(card).getByRole('button', { name: 'Delete all people' }));
    expect(card).toHaveTextContent('Delete all 8 people and their proof now?');
    expect(requests.some((r) => r.operation === 'DeleteAllContacts')).toBe(false);
    await user.click(within(card).getByRole('button', { name: 'Delete all people' }));

    await waitFor(() => {
      expect(card).toHaveTextContent('0 people on 6 jobs.');
    });
  });

  it('shows nothing about people while People is off and nothing is kept', async () => {
    answers();
    server.use(
      api.query('PeopleEnabled', () => HttpResponse.json({ data: { peopleEnabled: false } })),
      api.query('PeopleSummary', () =>
        HttpResponse.json({
          data: { peopleSummary: { contacts: 0, jobs: 0, blocked: 0, hasData: false } },
        }),
      ),
    );
    renderWithData(<AccountSettings goAway={vi.fn()} />);
    expect(await screen.findByRole('region', { name: 'Download my data' })).toBeVisible();
    expect(screen.queryByRole('region', { name: 'People you keep' })).not.toBeInTheDocument();
  });

  it('still lets you delete your people after People was switched off for you', async () => {
    answers();
    server.use(
      api.query('PeopleEnabled', () => HttpResponse.json({ data: { peopleEnabled: false } })),
      api.query('PeopleSummary', () =>
        HttpResponse.json({
          data: { peopleSummary: { contacts: 3, jobs: 2, blocked: 0, hasData: true } },
        }),
      ),
    );
    renderWithData(<AccountSettings goAway={vi.fn()} />);
    const card = await screen.findByRole('region', { name: 'People you keep' });
    // Delete all and the "do not contact" list sit behind ⋯.
    await userEvent.click(
      within(card).getByRole('button', { name: 'Delete all, or unblock someone' }),
    );
    expect(card).toHaveTextContent('3 people on 2 jobs.');
    expect(within(card).getByRole('button', { name: 'Delete all people' })).toBeEnabled();
  });

  it('unblocks one email or clears the "do not contact" list after asking (M5)', async () => {
    answers();
    let blocked = 3;
    server.use(
      api.query('PeopleEnabled', () => HttpResponse.json({ data: { peopleEnabled: true } })),
      api.query('PeopleSummary', () =>
        HttpResponse.json({
          data: { peopleSummary: { contacts: 0, jobs: 0, blocked, hasData: blocked > 0 } },
        }),
      ),
      api.mutation('UnblockEmail', ({ variables }) => {
        requests.push({ operation: 'UnblockEmail', variables });
        blocked -= 1;
        return HttpResponse.json({ data: { unblockEmail: 1 } });
      }),
      api.mutation('ClearBlockedContacts', () => {
        requests.push({ operation: 'ClearBlockedContacts', variables: {} });
        blocked = 0;
        return HttpResponse.json({ data: { clearBlockedContacts: 2 } });
      }),
    );
    const user = userEvent.setup();
    renderWithData(<AccountSettings goAway={vi.fn()} />);
    const card = await screen.findByRole('region', { name: 'People you keep' });
    // Delete all and the "do not contact" list sit behind ⋯.
    await userEvent.click(
      within(card).getByRole('button', { name: 'Delete all, or unblock someone' }),
    );
    expect(guideText(within(card).getByRole('button', { name: 'People you keep' }))).toContain(
      'pseudonymous, not anonymous',
    );

    await user.type(within(card).getByLabelText('Email to unblock'), 'anna@acme.de');
    await user.click(within(card).getByRole('button', { name: 'Unblock this email' }));
    expect(await within(card).findByText('Unblocked. They can be found again.')).toBeVisible();
    expect(requests.find((r) => r.operation === 'UnblockEmail')?.variables).toEqual({
      email: 'anna@acme.de',
    });

    await user.click(within(card).getByRole('button', { name: 'Clear "do not contact" list' }));
    expect(card).toHaveTextContent('Remove all 2 entries?');
    expect(requests.some((r) => r.operation === 'ClearBlockedContacts')).toBe(false);
    await user.click(within(card).getByRole('button', { name: 'Clear "do not contact" list' }));
    expect(await within(card).findByText('Your "do not contact" list is empty.')).toBeVisible();
  });
});
