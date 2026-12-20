import { createQueryClient, DataProvider, makeStore } from '@jobsearch/data';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Intl } from '@/test/intl';
import { ADMIN, api, queuesState, server, session } from '@/test/server';
import { withTip } from '../../test/tips';
import { AdminPage } from './AdminPage';
import { failedReason } from './components/QueuesPanel';

const ago = (seconds: number) => new Date(Date.now() - seconds * 1000).toISOString();

beforeEach(() => {
  session.user = ADMIN;
  queuesState.sent.length = 0;
  queuesState.data = {
    driver: 'bullmq',
    redisOk: true,
    redisMemory: 12,
    lagSeconds: 0,
    workers: 3,
    lastBeatAt: ago(4),
    alarm: false,
    queues: [
      { queue: 'ai', waiting: 6, running: 4, delayed: 0, failed: 1 },
      { queue: 'sync', waiting: 0, running: 1, delayed: 2, failed: 0 },
      { queue: 'system', waiting: 0, running: 0, delayed: 41, failed: 0 },
    ],
    failed: [
      { id: 9, kind: 'apply-kits', queue: 'ai', code: 'AI_KEY_INVALID', failedAt: ago(600) },
    ],
  };
  server.use(api.query('AdminUsers', () => HttpResponse.json({ data: { adminUsers: [] } })));
});

function renderQueues() {
  window.history.pushState({}, '', '/admin?tab=queues');
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({ queries: { retry: false }, mutations: { retry: false } });
  render(
    <Intl locale="en">
      <DataProvider store={makeStore()} queryClient={queryClient}>
        <AdminPage />
      </DataProvider>
    </Intl>,
  );
}

describe('Admin › Queues', () => {
  it('says why jobs were given up, in words, and explains the failed count', async () => {
    queuesState.data.failed = [
      { id: 1, kind: 'apply-kits', queue: 'ai', code: 'GEMINI_BUSY_503', failedAt: ago(60) },
      { id: 2, kind: 'apply-kits', queue: 'ai', code: 'AI_ERROR_400', failedAt: ago(60) },
      { id: 3, kind: 'apply-kits', queue: 'ai', code: 'AI_LIMIT', failedAt: ago(60) },
      { id: 4, kind: 'apply-kits', queue: 'ai', code: 'KEY_REFUSED', failedAt: ago(60) },
      { id: 5, kind: 'x', queue: 'ai', code: 'AI_UNREACHABLE', failedAt: ago(60) },
      { id: 6, kind: 'x', queue: 'ai', code: 'AI_ERROR', failedAt: ago(60) },
      { id: 7, kind: 'x', queue: 'ai', code: 'NONE_WRITTEN', failedAt: ago(60) },
      { id: 8, kind: 'x', queue: 'ai', code: 'WHATEVER_ELSE', failedAt: ago(60) },
    ];
    renderQueues();
    await userEvent.setup().click(await screen.findByRole('tab', { name: 'Queues' }));
    expect(await screen.findByText(/Gemini was busy \(503\)/)).toBeInTheDocument();
    for (const text of [
      /error \(400\)/,
      /limit was reached/,
      /key was refused/,
      /could not be reached/,
      /could not answer/,
      /No kit could be written/,
    ]) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
    // Only a count above 0 is red and has the tip; zeros stay plain.
    expect(
      withTip(document, 'span', 'Number of jobs that failed in the last 24 hours.'),
    ).toHaveLength(1);
  });

  it('shows workers, lag and counts per queue, with no user data', async () => {
    renderQueues();
    await userEvent.setup().click(await screen.findByRole('tab', { name: 'Queues' }));
    expect(await screen.findByText('BullMQ')).toBeInTheDocument();
    expect(screen.getByText('12% of its memory used')).toBeInTheDocument();
    expect(screen.getByText('0 s')).toBeInTheDocument();
    expect(screen.getByText(/last check-in/)).toBeInTheDocument();
    const ai = screen.getByRole('row', { name: /^AI/ });
    expect(
      within(ai)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    ).toEqual(['6', '4', '0', '1']);
    expect(screen.getByRole('row', { name: /Timed tasks/ })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText('apply-kits')).toBeInTheDocument();
    expect(screen.getByText('AI_KEY_INVALID')).toBeInTheDocument();
  });

  it('retries or removes a given-up job with the tick and X buttons', async () => {
    const user = userEvent.setup();
    renderQueues();
    await user.click(await screen.findByRole('tab', { name: 'Queues' }));
    await user.click(await screen.findByRole('button', { name: 'Try again from the start' }));
    await user.click(screen.getByRole('button', { name: 'Remove this job' }));
    await vi.waitFor(() => {
      expect(queuesState.sent).toEqual([
        { operation: 'RetryFailedJob', id: 9 },
        { operation: 'RemoveFailedJob', id: 9 },
      ]);
    });
  });

  it('warns in red when no worker runs, and marks the tab', async () => {
    queuesState.data = {
      ...queuesState.data,
      workers: 0,
      lastBeatAt: null,
      redisOk: false,
      redisMemory: null,
      lagSeconds: 7_400,
      alarm: true,
      failed: [],
    };
    renderQueues();
    const tab = await screen.findByRole('tab', { name: /Queues/ });
    expect(await within(tab).findByText('Problem with background jobs')).toBeInTheDocument();
    await userEvent.setup().click(tab);
    expect(await screen.findByRole('alert')).toHaveTextContent(/No worker has checked in/);
    expect(screen.getByText('none in the last minute')).toBeInTheDocument();
    expect(screen.getByText('Down')).toBeInTheDocument();
    expect(screen.getByText('2 h')).toBeInTheDocument();
    expect(screen.getByText('No job was given up in the last 24 hours.')).toBeInTheDocument();
  });

  it('counts given-up jobs on the tab, in red', async () => {
    renderQueues();
    const tab = await screen.findByRole('tab', { name: /Queues/ });
    expect(await within(tab).findByText(', 1 gave up in the last 24 hours')).toBeInTheDocument();
    expect(within(tab).getByText('1')).toBeInTheDocument();
  });

  it('says why when only the lag is too long', async () => {
    queuesState.data = { ...queuesState.data, lagSeconds: 400, alarm: true };
    renderQueues();
    await userEvent.setup().click(await screen.findByRole('tab', { name: /Queues/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/waited over 5 minutes/);
    expect(screen.getByText('6 min')).toBeInTheDocument();
  });

  it('copes with a queue it has no name for, Redis without a memory limit, and a failed retry', async () => {
    queuesState.data = {
      ...queuesState.data,
      driver: 'postgres',
      redisMemory: null,
      queues: [{ queue: 'later-queue', waiting: 1, running: 0, delayed: 0, failed: 0 }],
      failed: [{ id: 3, kind: 'new-kind', queue: 'later-queue', code: 'ERROR', failedAt: ago(30) }],
    };
    server.use(
      api.mutation('RetryFailedJob', () =>
        HttpResponse.json({
          errors: [
            { message: 'x', extensions: { apiCode: 'JOB_NOT_FOUND', apiParams: { id: 3 } } },
          ],
        }),
      ),
    );
    const user = userEvent.setup();
    renderQueues();
    await user.click(await screen.findByRole('tab', { name: 'Queues' }));
    expect(await screen.findByText('Postgres')).toBeInTheDocument();
    expect(screen.getByText('Holds job ids only, never data')).toBeInTheDocument();
    expect(screen.getByRole('row', { name: /later-queue/ })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again from the start' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Job 3 was not found.');
  });

  it('shows the API error when it fails to load', async () => {
    server.use(
      api.query('AdminQueues', () =>
        HttpResponse.json({ errors: [{ message: 'x', extensions: { apiCode: 'ADMIN_ONLY' } }] }),
      ),
    );
    renderQueues();
    await userEvent.setup().click(await screen.findByRole('tab', { name: /Queues/ }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });
});

describe('failedReason', () => {
  it('names Amazon Nova when it was busy', () => {
    const t = (key: string, values?: Record<string, string>) =>
      `${key} ${values?.provider ?? ''} ${values?.status ?? ''}`;
    expect(failedReason('NOVA_BUSY_503', t)).toBe('reason.busy Amazon Nova 503');
  });
});
