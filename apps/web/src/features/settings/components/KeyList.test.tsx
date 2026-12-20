import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse } from 'msw';
import { renderWithData } from '../../profile/test/render';
import { api, apiKeys, poolKey, RM_RUNNING, server } from '../../profile/test/server';
import { SettingsPage } from '../SettingsPage';
import { serviceById } from './keyServices';

const SAVED = { model: null, credits: null, updatedAt: '2026-12-08T12:00:00.000Z' };

/** The rows of your list, as their visible service names. */
async function rows() {
  await screen.findByRole('list', { name: 'AI' });
  return ['Job sources', 'AI', 'People finder'].flatMap((group) => {
    const list = screen.queryByRole('list', { name: group });
    return list
      ? within(list)
          .queryAllByRole('listitem')
          .map((row) => row.textContent)
      : [];
  });
}

describe('Settings > API keys list', () => {
  it('lists only what you use: keys you saved and the AI in use', async () => {
    apiKeys.push({ kind: 'GEMINI', last4: 'g000', ...SAVED, model: 'gemini-4-hydrogen' });
    renderWithData(<SettingsPage />);
    const names = await rows();
    // Job boards that need no key always run, so the list does not show them.
    expect(names.some((row) => row.includes('Arbeitsagentur'))).toBe(false);
    // Claude is in use (no key yet), Gemini has a key; OpenAI has neither, so it waits in "Add a service".
    expect(names.some((row) => row.includes('ClaudeIn useNot set'))).toBe(true);
    expect(names.some((row) => row.includes('GeminiConnectedgemini-4-hydrogen'))).toBe(true);
    expect(names.some((row) => row.includes('OpenAI'))).toBe(false);
    expect(names.some((row) => row.includes('JSearch'))).toBe(false);
    // With a key saved, the "pick your first key" catalogue is not shown.
    expect(screen.queryByText('Pick a service to add your first key')).toBeNull();
  });

  it('shows the default model when you left the model box empty', async () => {
    apiKeys.push({ kind: 'ANTHROPIC', last4: 'c000', ...SAVED });
    renderWithData(<SettingsPage />);
    const ai = await screen.findByRole('list', { name: 'AI' });
    expect(await within(ai).findByText('claude-sonnet-5-5')).toBeVisible();
  });

  it('says when the JSearch limit is used up', async () => {
    apiKeys.push({
      kind: 'JSEARCH',
      last4: 'wxyz',
      ...SAVED,
      monthlyLimit: 200,
      usedThisMonth: 200,
      limitReached: true,
    });
    renderWithData(<SettingsPage />);
    expect(await screen.findByText('Limit used up')).toBeVisible();
    expect(screen.getByText('200 / 200 this month')).toBeVisible();
  });

  it('shows a lent JobsPipe key on the list', async () => {
    Object.assign(poolKey, { state: 'APPROVED' });
    renderWithData(<SettingsPage />);
    expect(await screen.findByText('Lent key')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Manage JobsPipe' })).toBeVisible();
  });

  it('shows the keys Hunter and Brave on the list once saved', async () => {
    server.use(
      api.query('PeopleEnabled', () => HttpResponse.json({ data: { peopleEnabled: true } })),
    );
    apiKeys.push({ kind: 'HUNTER', last4: 'h000', ...SAVED });
    renderWithData(<SettingsPage />);
    const people = await screen.findByRole('list', { name: 'People finder' });
    expect(within(people).getByText('Hunter.io')).toBeVisible();
    expect(within(people).getByText('—')).toBeVisible();
    expect(within(people.parentElement as HTMLElement).queryByText('No keys here yet.')).toBeNull();
  });

  it("says Resume-Matcher is not running, in an admin's words", async () => {
    server.use(
      api.query('Me', () =>
        HttpResponse.json({
          data: {
            me: {
              id: 'u1',
              email: 'a@b.c',
              name: 'A',
              role: 'ADMIN',
              locale: 'en',
              aiProvider: 'ANTHROPIC',
            },
          },
        }),
      ),
      api.query('ResumeMatcherStatus', () =>
        HttpResponse.json({ data: { resumeMatcherStatus: { ...RM_RUNNING, reachable: false } } }),
      ),
    );
    renderWithData(<SettingsPage />);
    const ai = await screen.findByRole('list', { name: 'AI' });
    expect(await within(ai).findByText(/not running|not available/i)).toBeVisible();
  });

  it('finds a service by name, and says when nothing matches', async () => {
    const user = userEvent.setup();
    renderWithData(<SettingsPage />);
    await screen.findByRole('list', { name: 'AI' });
    const search = screen.getByRole('searchbox', { name: 'Search your services' });

    await user.type(search, 'clau');
    expect(await rows()).toHaveLength(1);
    expect(screen.queryByRole('list', { name: 'Job sources' })).toBeNull();

    await user.clear(search);
    await user.type(search, 'zzz');
    expect(screen.getByText('Nothing found.')).toBeVisible();
  });

  it('shows one group with the filter chips', async () => {
    const user = userEvent.setup();
    renderWithData(<SettingsPage />);
    await screen.findByRole('list', { name: 'Job sources' });
    const chips = screen.getByRole('radiogroup', { name: 'Show' });

    await user.click(within(chips).getByRole('radio', { name: 'AI' }));
    expect(within(chips).getByRole('radio', { name: 'AI' })).toBeChecked();
    expect(screen.queryByRole('list', { name: 'Job sources' })).toBeNull();
    expect(screen.getByRole('list', { name: 'AI' })).toBeVisible();

    await user.click(within(chips).getByRole('radio', { name: 'All' }));
    expect(screen.getByRole('list', { name: 'Job sources' })).toBeVisible();
  });

  it('searches the "Add a service" catalogue, and Manage opens a connected one', async () => {
    apiKeys.push({ kind: 'JSEARCH', last4: 'wxyz', ...SAVED, monthlyLimit: 200, usedThisMonth: 3 });
    const user = userEvent.setup();
    renderWithData(<SettingsPage />);
    await screen.findByText('3 / 200 this month');
    await user.click(screen.getByRole('button', { name: 'Add a service' }));
    const add = screen.getByRole('dialog', { name: 'Add a service' });
    const search = within(add).getByRole('searchbox', { name: 'Search all services' });

    // It also searches the short descriptions: "LinkedIn" finds JSearch and Brave's text.
    await user.type(search, 'google');
    expect(
      within(add)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([expect.stringContaining('JSearch'), expect.stringContaining('Gemini')]);
    await user.clear(search);
    await user.type(search, 'nothing like this');
    expect(within(add).getByText('Nothing found.')).toBeVisible();
    await user.clear(search);

    await user.click(within(add).getByRole('button', { name: 'Manage JSearch' }));
    expect(await screen.findByRole('dialog', { name: 'JSearch' })).toBeVisible();
    expect(screen.queryByRole('dialog', { name: 'Add a service' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog', { name: 'JSearch' })).toBeNull();
  });

  it('closes "Add a service" with its ✕', async () => {
    const user = userEvent.setup();
    renderWithData(<SettingsPage />);
    await user.click(await screen.findByRole('button', { name: 'Add a service' }));
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog', { name: 'Add a service' })).toBeNull();
  });

  it('shows an error when the keys do not load', async () => {
    server.use(api.query('MyApiKeys', () => HttpResponse.json({ errors: [{ message: 'down' }] })));
    renderWithData(<SettingsPage />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load your keys');
  });
});

describe('keyServices', () => {
  it('finds a service by id and refuses an unknown one', () => {
    expect(serviceById('JSEARCH').initials).toBe('JS');
    expect(() => serviceById('NOPE')).toThrow('Unknown key service NOPE');
  });
});
