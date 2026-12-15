import { describe, expect, it } from 'vitest';
import { describe as describeReport, runQueueCommand } from './queue-cli';

describe('queue-cli', () => {
  it('reports what a rebuild did, and warns about jobs still running', () => {
    const text = describeReport('rebuild', {
      published: 12,
      expired: 2,
      schedulers: 13,
      stillRunning: 1,
    });
    expect(text.split('\n')).toEqual([
      'rebuild: 12 waiting jobs published to BullMQ',
      '2 jobs with an expired lease went back to the queue',
      '13 timed tasks installed as BullMQ schedulers',
      expect.stringMatching(/^1 jobs are still running/),
    ]);
    expect(
      describeReport('rebuild', { published: 0, expired: 0, schedulers: 13, stillRunning: 0 }),
    ).not.toMatch(/still running/);
  });

  it('shows the help for an unknown command, without starting the app', async () => {
    expect(await runQueueCommand('delete-everything')).toMatch(/^Usage:/);
    // The old cut-over from the Postgres queue is gone.
    expect(await runQueueCommand('cutover')).toMatch(/^Usage:/);
  });
});
