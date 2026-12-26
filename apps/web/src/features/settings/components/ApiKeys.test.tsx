import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse } from 'msw';
import { guideText } from '../../../test/tips';
import { renderWithData } from '../../profile/test/render';
import { api, apiKeys, me, poolKey, PROFILE, requests, server } from '../../profile/test/server';
import { SettingsPage } from '../SettingsPage';

/** One key's card, found by its heading ("JobsPipe token", "Claude API key"…). */
async function card(name: string) {
  const heading = await screen.findByRole('heading', { name });
  return within(heading.closest('[data-key-row]') as HTMLElement);
}

type User = ReturnType<typeof userEvent.setup>;

/**
 * Opens a service's Manage panel: from its row in your list when it has one, otherwise from
 * "Add a service".
 */
async function open(user: User, name: string) {
  await screen.findByRole('list', { name: 'Job sources' });
  const escaped = name.replace(/[()]/g, '\\$&');
  const button = new RegExp(`^(Manage ${escaped}|Add your ${escaped} key)$`);
  const inList = screen.queryAllByRole('button', { name: button });
  const first = inList[0];
  if (first) {
    await user.click(first);
  } else {
    await user.click(screen.getByRole('button', { name: 'Add a service' }));
    const add = screen.getByRole('dialog', { name: 'Add a service' });
    await user.click(within(add).getByRole('button', { name: button }));
  }
  return screen.findByRole('dialog', { name });
}

describe('Settings > API keys', () => {
  it('saves a JobsPipe token, then shows only its last 4 characters', async () => {
    const user = userEvent.setup();
    renderWithData(<SettingsPage />);
    await open(user, 'JobsPipe');
    const jobHunter = await card('JobsPipe token');
    expect(jobHunter.getByText('Not set')).toBeVisible();

    await user.type(jobHunter.getByLabelText('JobsPipe token'), 'jp_secret_a9F2');
    await user.click(jobHunter.getByRole('button', { name: 'Save' }));

    expect(requests).toContainEqual({
      operation: 'SaveApiKey',
      variables: { input: { kind: 'JOBHUNTER', value: 'jp_secret_a9F2', model: null } },
    });
    // Once saved, the key is not shown at all, not even its last letters.
    expect(await jobHunter.findByRole('button', { name: 'Replace' })).toBeVisible();
    expect(jobHunter.getByText('Saved')).toBeVisible();
    expect(jobHunter.queryByText(/a9F2/)).not.toBeInTheDocument();
    expect(jobHunter.queryByLabelText('JobsPipe token')).not.toBeInTheDocument();
    expect(jobHunter.queryByText(/jp_secret/)).not.toBeInTheDocument();
  });

  it('tests a saved token and shows the credits left', async () => {
    apiKeys.push({
      kind: 'JOBHUNTER',
      last4: 'a9F2',
      model: null,
      credits: null,
      updatedAt: '2026-11-08T12:00:00.000Z',
    });
    const user = userEvent.setup();
    renderWithData(<SettingsPage />);
    expect(await screen.findByText('Connected')).toBeVisible();
    await open(user, 'JobsPipe');
    await user.click(await screen.findByRole('button', { name: 'Test' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Works · 412 credits left');
  });

  it('opens the box with ✎ Replace, and ✕ closes it again without saving', async () => {
    apiKeys.push({
      kind: 'JOBHUNTER',
      last4: 'a9F2',
      model: null,
      credits: null,
      updatedAt: '2026-11-08T12:00:00.000Z',
    });
    const user = userEvent.setup();
    renderWithData(<SettingsPage />);
    await open(user, 'JobsPipe');
    const jobHunter = await card('JobsPipe token');
    await user.click(await jobHunter.findByRole('button', { name: 'Replace' }));
    await user.type(jobHunter.getByLabelText('JobsPipe token'), 'jp_new');
    await user.click(jobHunter.getByRole('button', { name: 'Cancel' }));

    expect(jobHunter.queryByLabelText('JobsPipe token')).not.toBeInTheDocument();
    expect(jobHunter.getByRole('button', { name: 'Replace' })).toBeVisible();
    expect(requests.map((r) => r.operation)).not.toContain('SaveApiKey');
  });

  it('deletes a token only after you confirm', async () => {
    apiKeys.push({
      kind: 'JOBHUNTER',
      last4: 'a9F2',
      model: null,
      credits: 3,
      updatedAt: '2026-11-08T12:00:00.000Z',
    });
    const user = userEvent.setup();
    renderWithData(<SettingsPage />);
    expect(await screen.findByText('3 credits left')).toBeVisible();
    await open(user, 'JobsPipe');
    await user.click(await screen.findByRole('button', { name: 'Delete your JobsPipe token' }));
    const confirm = screen.getByRole('alertdialog');
    await user.click(within(confirm).getByRole('button', { name: 'Delete key' }));

    expect(requests).toContainEqual({
      operation: 'DeleteApiKey',
      variables: { kind: 'JOBHUNTER' },
    });
    expect(await (await card('JobsPipe token')).findByText('Not set')).toBeVisible();
  });

  it('shows in German', async () => {
    renderWithData(<SettingsPage />, 'de');
    expect(await screen.findByRole('heading', { name: 'API-Schlüssel' })).toBeVisible();
    const sources = await screen.findByRole('list', { name: 'Jobquellen' });
    // Claude is the AI in use, so it is on the list even without a key.
    expect(screen.getByText('Nicht eingerichtet')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Dienst hinzufügen' })).toBeVisible();
    // Job boards that need no key always run, so the list does not show them.
    expect(within(sources).queryByText('Arbeitsagentur')).toBeNull();
    // No key at all yet: every service is shown right away, ready to add.
    expect(
      screen.getByRole('heading', { name: 'Wähle einen Dienst für deinen ersten Schlüssel' }),
    ).toBeVisible();
  });
});

describe('Settings > API keys > AI', () => {
  it('saves a Claude key with a model and tests it for free', async () => {
    const user = userEvent.setup();
    renderWithData(<SettingsPage />);
    await open(user, 'Claude');
    const claude = await card('Claude API key');
    // Claude is in use already, so its switch is on and can't be turned off here.
    const use = screen.getByRole('checkbox', { name: 'Use this AI' });
    expect(use).toBeChecked();
    expect(use).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Use this AI' })).toHaveAccessibleDescription(
      /Copy-and-open buttons open Claude\./,
    );

    await user.type(claude.getByLabelText('Claude API key'), 'sk-ant-secret-Zx9q');
    await user.type(claude.getByLabelText('Model'), 'claude-haiku-5-5');
    await user.click(claude.getByRole('button', { name: 'Save' }));

    expect(requests).toContainEqual({
      operation: 'SaveApiKey',
      variables: {
        input: { kind: 'ANTHROPIC', value: 'sk-ant-secret-Zx9q', model: 'claude-haiku-5-5' },
      },
    });
    expect(await claude.findByRole('button', { name: 'Replace' })).toBeVisible();
    expect(claude.queryByText(/Zx9q/)).not.toBeInTheDocument();
    expect(claude.getByLabelText('Model')).toHaveValue('claude-haiku-5-5');

    await user.click(claude.getByRole('button', { name: 'Test' }));
    expect(await claude.findByRole('status')).toHaveTextContent('Works');
    expect(requests).toContainEqual({ operation: 'TestApiKey', variables: { kind: 'ANTHROPIC' } });
  });

  it('changes the model of a saved key without pasting the key again', async () => {
    apiKeys.push({
      kind: 'ANTHROPIC',
      last4: 'Zx9q',
      model: null,
      credits: null,
      updatedAt: '2026-11-08T12:00:00.000Z',
    });
    const user = userEvent.setup();
    renderWithData(<SettingsPage />);
    expect(await screen.findByText('claude-sonnet-5-5')).toBeVisible();
    await open(user, 'Claude');
    const claude = await card('Claude API key');
    const model = await claude.findByLabelText('Model');
    expect(model).toHaveAttribute('placeholder', 'claude-sonnet-5-5');

    await user.type(model, 'claude-opus-5-5');
    await user.click(claude.getByRole('button', { name: 'Save model' }));

    expect(requests).toContainEqual({
      operation: 'SetApiKeyModel',
      variables: { kind: 'ANTHROPIC', model: 'claude-opus-5-5' },
    });
  });

  it('switches to OpenAI, whose chat the copy-and-open buttons then open', async () => {
    const user = userEvent.setup();
    renderWithData(<SettingsPage />);
    await open(user, 'OpenAI (ChatGPT)');
    expect(screen.getByRole('button', { name: 'Use this AI' })).toHaveAccessibleDescription(
      /Copy-and-open buttons open ChatGPT\./,
    );

    await user.click(screen.getByRole('checkbox', { name: 'Use this AI' }));

    expect(requests).toContainEqual({
      operation: 'SetAiProvider',
      variables: { provider: 'OPENAI' },
    });
    expect(me.aiProvider).toBe('OPENAI');
    expect(await screen.findByRole('checkbox', { name: 'Use this AI' })).toBeChecked();
    const openai = await card('OpenAI API key');
    expect(openai.getByLabelText('Model')).toHaveAttribute('placeholder', 'gpt-5-mini');
  });

  it('offers Gemini with its free key and where to get one', async () => {
    const user = userEvent.setup();
    renderWithData(<SettingsPage />);
    await open(user, 'Gemini');

    await user.click(screen.getByRole('checkbox', { name: 'Use this AI' }));

    expect(requests).toContainEqual({
      operation: 'SetAiProvider',
      variables: { provider: 'GEMINI' },
    });
    const gemini = await card('Gemini API key');
    expect(gemini.getByLabelText('Model')).toHaveAttribute('placeholder', 'gemini-3.8-flash');
    expect(guideText(gemini.getByRole('button', { name: 'About Gemini API key' }))).toMatch(
      /aistudio\.google\.com/,
    );
    // No key yet: a link in words to where you get one.
    expect(gemini.getByRole('link', { name: /^Get a free Gemini key/ })).toHaveAttribute(
      'href',
      'https://aistudio.google.com/apikey',
    );
    expect(screen.getByRole('button', { name: 'Use this AI' })).toHaveAccessibleDescription(
      /Copy-and-open buttons open Gemini\./,
    );
  });

  it('offers Amazon Nova with its key, model and where to get one', async () => {
    const user = userEvent.setup();
    renderWithData(<SettingsPage />);
    await open(user, 'Amazon Nova');
    expect(screen.getByRole('button', { name: 'Use this AI' })).toHaveAccessibleDescription(
      /Copy-and-open buttons open Amazon Nova\./,
    );

    await user.click(screen.getByRole('checkbox', { name: 'Use this AI' }));

    expect(requests).toContainEqual({
      operation: 'SetAiProvider',
      variables: { provider: 'NOVA' },
    });
    const nova = await card('Amazon Nova API key');
    expect(nova.getByLabelText('Model')).toHaveAttribute('placeholder', 'nova-2-lite-v1');
    expect(guideText(nova.getByRole('button', { name: 'About Amazon Nova API key' }))).toMatch(
      /nova\.amazon\.com\/dev/,
    );
  });

  it('offers Amazon Nova as the backup AI once a Nova key is saved', async () => {
    const user = userEvent.setup();
    apiKeys.push({
      kind: 'NOVA',
      last4: 'k9Pa',
      model: null,
      credits: null,
      updatedAt: new Date().toISOString(),
    });
    renderWithData(<SettingsPage />);
    await open(user, 'Amazon Nova');

    const backup = await screen.findByRole('checkbox', { name: 'Backup AI: Amazon Nova' });
    expect(backup).not.toBeChecked();
    expect(guideText(screen.getByRole('button', { name: 'Backup AI: Amazon Nova' }))).toMatch(
      /If Claude hits its daily limit/,
    );
    await user.click(backup);
    expect(requests).toContainEqual({ operation: 'SetAiBackup', variables: { provider: 'NOVA' } });
    expect(backup).toBeChecked();
    await user.click(backup);
    expect(requests).toContainEqual({ operation: 'SetAiBackup', variables: { provider: null } });
  });

  it('offers any other AI with a key as the backup, never your main AI', async () => {
    const user = userEvent.setup();
    apiKeys.push({
      kind: 'GEMINI',
      last4: 'g3Mi',
      model: null,
      credits: null,
      updatedAt: new Date().toISOString(),
    });
    renderWithData(<SettingsPage />);
    await open(user, 'Gemini');
    const backup = await screen.findByRole('checkbox', { name: 'Backup AI: Gemini' });
    await user.click(backup);
    expect(requests).toContainEqual({
      operation: 'SetAiBackup',
      variables: { provider: 'GEMINI' },
    });
    // Claude is your main AI here: its own panel offers no backup switch.
    await open(user, 'Claude');
    await card('Claude API key');
    expect(screen.queryByRole('checkbox', { name: 'Backup AI: Claude' })).toBeNull();
  });

  it('shows no backup switch without a Nova key', async () => {
    const user = userEvent.setup();
    renderWithData(<SettingsPage />);
    await open(user, 'Amazon Nova');
    await card('Amazon Nova API key');
    expect(screen.queryByRole('checkbox', { name: 'Backup AI: Amazon Nova' })).toBeNull();
  });

  it('does not list Resume-Matcher: it runs by itself', async () => {
    renderWithData(<SettingsPage />);
    const ai = await screen.findByRole('list', { name: 'AI' });
    expect(within(ai).queryByText('Resume-Matcher')).not.toBeInTheDocument();
  });
});

describe('Settings > Notifications', () => {
  it('saves the two notification settings on their own', async () => {
    const user = userEvent.setup();
    renderWithData(<SettingsPage />);
    await user.click(screen.getByRole('tab', { name: 'Notifications' }));

    const box = await screen.findByRole('checkbox', {
      name: /Tell me when a scheduled search finds new jobs/,
    });
    expect(box).toBeChecked();
    // No Save button: a new Fit % saves by itself, and so does the switch.
    await user.selectOptions(screen.getByLabelText('A job fits me from'), '70');

    expect(await screen.findByText('Saved.')).toBeVisible();
    expect(requests).toContainEqual({
      operation: 'UpdateNotificationSettings',
      variables: { input: { notifyNewMatches: PROFILE.notifyNewMatches, matchFitMin: 70 } },
    });

    await user.click(box);
    expect(requests).toContainEqual({
      operation: 'UpdateNotificationSettings',
      variables: { input: { notifyNewMatches: false, matchFitMin: 70 } },
    });
    expect(screen.getByLabelText('A job fits me from')).toBeDisabled();
    expect(screen.getByText('Always on')).toBeVisible();
  });

  it('asks the admin for a token and shows a lent one without any part of it', async () => {
    const user = userEvent.setup();
    renderWithData(<SettingsPage />);
    await open(user, 'JobsPipe');
    await user.click(await screen.findByRole('button', { name: 'Request a token' }));
    expect(requests).toContainEqual({ operation: 'RequestPoolKey', variables: {} });

    expect(await screen.findByText('From the admin')).toBeVisible();
    expect(screen.getByText('Limit: 500 credits · 0 used')).toBeVisible();
    // The first ⓘ is the lent key's; your own token's card sits folded below it.
    expect(
      screen.getAllByRole('button', { name: 'About JobsPipe token' })[0],
    ).toHaveAccessibleDescription(/\(hidden\)/);

    await user.click(screen.getByRole('button', { name: 'Give back to the pool' }));
    expect(requests).toContainEqual({ operation: 'GivePoolKeyBack', variables: {} });
    expect(await screen.findByRole('button', { name: 'Request a token' })).toBeVisible();
  });

  it('hides the request when you have your own token', async () => {
    apiKeys.push({
      kind: 'JOBHUNTER',
      last4: 'a9F2',
      model: null,
      credits: null,
      updatedAt: '2026-11-08T12:00:00.000Z',
    });
    const user = userEvent.setup();
    renderWithData(<SettingsPage />);
    await open(user, 'JobsPipe');
    expect(await screen.findByText('Saved')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Request a token' })).not.toBeInTheDocument();
  });
  it('shows a waiting request that can be cancelled', async () => {
    Object.assign(poolKey, { state: 'PENDING', requestedAt: new Date().toISOString() });
    const user = userEvent.setup();
    renderWithData(<SettingsPage />);
    // Waiting for a lent key puts JobsPipe on your list, with an amber "Waiting".
    expect(await screen.findByText('Waiting')).toBeVisible();
    await open(user, 'JobsPipe');
    expect(await screen.findByText('Request sent')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Cancel request' }));
    expect(requests).toContainEqual({ operation: 'CancelPoolKeyRequest', variables: {} });
    expect(await screen.findByRole('button', { name: 'Request a token' })).toBeVisible();
  });

  it('says to come back in about 24 hours, with the time and what is left', async () => {
    const hour = 60 * 60 * 1000;
    Object.assign(poolKey, {
      state: 'PENDING',
      requestedAt: new Date(Date.now() - 8 * hour).toISOString(),
      readyAt: new Date(Date.now() + 16 * hour - 60_000).toISOString(),
    });
    renderWithData(<SettingsPage />);
    await open(userEvent.setup(), 'JobsPipe');
    expect(
      await screen.findByText('Request received. Please come back in about 24 hours.'),
    ).toBeVisible();
    expect(screen.getByText(/Your key is ready after/)).toBeVisible();
    expect(screen.getByRole('progressbar', { name: 'About 16 hours left' })).toHaveAttribute(
      'aria-valuenow',
      '33',
    );
    expect(screen.getByRole('button', { name: 'Cancel request' })).toBeVisible();
  });

  it('says no key is free yet when the wait is over', async () => {
    Object.assign(poolKey, {
      state: 'PENDING',
      requestedAt: '2026-11-01T10:00:00.000Z',
      readyAt: '2026-11-02T10:00:00.000Z',
    });
    renderWithData(<SettingsPage />);
    await open(userEvent.setup(), 'JobsPipe');
    expect(await screen.findByText('No key is free yet.')).toBeVisible();
  });

  it('shows a no with its note and the date to ask again', async () => {
    Object.assign(poolKey, {
      state: 'DENIED',
      note: 'Try later',
      askAgainAt: '2026-11-29T10:00:00.000Z',
    });
    renderWithData(<SettingsPage />);
    await open(userEvent.setup(), 'JobsPipe');
    expect(await screen.findByText('Request denied')).toBeVisible();
    expect(screen.getByText('Note: “Try later”', { exact: false })).toBeVisible();
    expect(screen.getByText(/You can ask again on Nov 29, 2026/)).toBeVisible();
    expect(screen.getByText('use your own key')).toBeVisible();
  });

  it('shows no waiting-list box when the pool is empty', async () => {
    poolKey.poolEmpty = true;
    renderWithData(<SettingsPage />);
    await open(userEvent.setup(), 'JobsPipe');
    expect((await screen.findAllByText('JobsPipe token')).length).toBeGreaterThan(0);
    expect(screen.queryByText('No keys are free right now.')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Join the waiting list' })).not.toBeInTheDocument();
  });

  it("shows the JSearch key with this month's requests, and saves your plan's limit", async () => {
    apiKeys.push({
      kind: 'JSEARCH',
      last4: 'wxyz',
      model: null,
      credits: null,
      updatedAt: '2026-11-29T12:00:00.000Z',
      monthlyLimit: 200,
      usedThisMonth: 182,
      limitReached: false,
    });
    const user = userEvent.setup();
    renderWithData(<SettingsPage />);
    expect(await screen.findByText('182 / 200 this month')).toBeVisible();
    await open(user, 'JSearch');
    const jsearch = await card('JSearch key');
    expect(jsearch.getByText('182 / 200')).toBeVisible();
    expect(jsearch.getByRole('progressbar', { name: 'Used this month' })).toHaveAttribute(
      'aria-valuenow',
      '182',
    );
    expect(jsearch.getByText(/Almost used up: 182 of 200/)).toBeVisible();
    expect(jsearch.getByRole('link', { name: /^Get your key here/ })).toHaveAttribute(
      'href',
      'https://app.openwebninja.com/api/jsearch',
    );

    const limit = jsearch.getByRole('textbox', { name: 'My monthly limit' });
    await user.clear(limit);
    await user.type(limit, '10000');
    await user.click(jsearch.getByRole('button', { name: 'Save limit' }));

    expect(requests).toContainEqual({
      operation: 'SetApiKeyLimit',
      variables: { input: { kind: 'JSEARCH', limit: 10000 } },
    });
    expect(await jsearch.findByText('182 / 10000')).toBeVisible();
  });

  it('links to where you get a JobsPipe token', async () => {
    renderWithData(<SettingsPage />);
    await open(userEvent.setup(), 'JobsPipe');
    const jobsPipe = await card('JobsPipe token');
    expect(jobsPipe.getByRole('link', { name: /^Get your token here/ })).toHaveAttribute(
      'href',
      'https://jobspipe.dev',
    );
  });

  it('lists The Jobs API first, with the jobs and requests left this month', async () => {
    apiKeys.push({
      kind: 'THEJOBSAPI',
      last4: 'tj42',
      model: null,
      credits: 8420,
      requestsLeft: 4960,
      updatedAt: '2026-12-26T08:00:00.000Z',
    });
    server.use(
      api.mutation('TestApiKey', () =>
        HttpResponse.json({ data: { testApiKey: { ok: true, credits: 8419, error: null } } }),
      ),
    );
    const user = userEvent.setup();
    renderWithData(<SettingsPage />);
    const sources = await screen.findByRole('list', { name: 'Job sources' });
    expect(within(sources).getAllByRole('listitem')[0]).toHaveTextContent('The Jobs API');
    expect(
      within(sources).getByText('8,420 jobs left · 4,960 requests left this month'),
    ).toBeVisible();

    await open(user, 'The Jobs API');
    const box = await card('The Jobs API key');
    expect(box.getByRole('link', { name: /^Get your key here/ })).toHaveAttribute(
      'href',
      'https://thejobsapi.com/sign-up',
    );
    await user.click(box.getByRole('button', { name: 'Test' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Works · 8,419 jobs left');
  });

  it('saves the Adzuna App ID and key together, with a link to get them', async () => {
    const user = userEvent.setup();
    renderWithData(<SettingsPage />);
    await open(user, 'Adzuna');
    const adzuna = await card('Adzuna App ID and key');
    expect(adzuna.getByRole('link', { name: /^Get your key here/ })).toHaveAttribute(
      'href',
      'https://developer.adzuna.com/signup',
    );
    const save = adzuna.getByRole('button', { name: 'Save' });
    await user.type(adzuna.getByLabelText('App ID'), 'a1b2c3d4');
    // Both parts are needed.
    expect(save).toBeDisabled();
    await user.type(adzuna.getByLabelText('App key'), 'k'.repeat(32));
    await user.click(save);

    expect(requests).toContainEqual({
      operation: 'SaveApiKey',
      variables: { input: { kind: 'ADZUNA', value: `a1b2c3d4:${'k'.repeat(32)}`, model: null } },
    });
  });

  it('shows the People finder only when People is on', async () => {
    renderWithData(<SettingsPage />);
    await screen.findByRole('list', { name: 'AI' });
    expect(screen.queryByRole('heading', { name: 'People finder' })).toBeNull();
    expect(screen.queryByRole('radio', { name: 'People finder' })).toBeNull();
  });

  it('saves a Hunter key for the People finder, with a link to get one', async () => {
    server.use(
      api.query('PeopleEnabled', () => HttpResponse.json({ data: { peopleEnabled: true } })),
    );
    const user = userEvent.setup();
    renderWithData(<SettingsPage />);
    expect((await screen.findAllByRole('heading', { name: 'People finder' }))[0]).toBeVisible();
    expect(screen.getByText('Job ad, job page and company website: always on')).toBeVisible();
    // No key yet: the group says so, and its "Add key" opens the catalogue on this group.
    const people = screen.getByRole('list', { name: 'People finder' }).parentElement as HTMLElement;
    expect(within(people).getByText('No keys here yet.')).toBeVisible();
    await user.click(within(people).getByRole('button', { name: 'Add key' }));
    const add = screen.getByRole('dialog', { name: 'Add a service' });
    expect(within(add).getByRole('radio', { name: 'People finder' })).toBeChecked();
    await user.click(within(add).getByRole('button', { name: 'Add your Hunter.io key' }));
    expect(await screen.findByRole('dialog', { name: 'Hunter.io' })).toBeVisible();
    const hunter = await card('Hunter.io key (optional)');
    expect(hunter.getByRole('link', { name: /^Get your key here/ })).toHaveAttribute(
      'href',
      'https://hunter.io/api',
    );
    await user.type(hunter.getByLabelText('Hunter.io key (optional)'), 'h'.repeat(40));
    await user.click(hunter.getByRole('button', { name: 'Save' }));
    expect(requests).toContainEqual({
      operation: 'SaveApiKey',
      variables: { input: { kind: 'HUNTER', value: 'h'.repeat(40), model: null } },
    });
  });

  it('saves a Brave Search key for Find automatically, with a link to get one', async () => {
    server.use(
      api.query('PeopleEnabled', () => HttpResponse.json({ data: { peopleEnabled: true } })),
    );
    const user = userEvent.setup();
    renderWithData(<SettingsPage />);
    await open(user, 'Brave Search');
    const brave = await card('Brave Search key (optional)');
    expect(guideText(brave.getAllByRole('button', { name: /^About / })[0]!)).toMatch(
      /at most 10 a day/,
    );
    expect(
      brave.getByRole('link', { name: /^Get your key here \(plan "Search"\)/ }),
    ).toHaveAttribute('href', 'https://api-dashboard.search.brave.com/app/keys');
    await user.type(brave.getByLabelText('Brave Search key (optional)'), 'b'.repeat(32));
    await user.click(brave.getByRole('button', { name: 'Save' }));
    expect(requests).toContainEqual({
      operation: 'SaveApiKey',
      variables: { input: { kind: 'BRAVE', value: 'b'.repeat(32), model: null } },
    });
  });
});
