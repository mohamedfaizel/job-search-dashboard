import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LimitsRedis } from '../common/limits/limits-redis';
import type { JobRunnerService } from '../outbox/job-runner.service';
import { BEAT_EVERY_MS, HeartbeatService } from './heartbeat.service';

function setup(enabled: boolean) {
  const beat = vi.fn(() => Promise.resolve());
  const service = new HeartbeatService(
    { beat } as unknown as LimitsRedis,
    { enabled, workerId: 'host:1:abc' } as unknown as JobRunnerService,
  );
  return { service, beat };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('HeartbeatService', () => {
  it('beats at start and every 15 seconds in a process that runs jobs', async () => {
    vi.useFakeTimers();
    const { service, beat } = setup(true);
    service.onApplicationBootstrap();
    expect(beat).toHaveBeenCalledTimes(1);
    expect(beat).toHaveBeenCalledWith('host:1:abc', expect.any(Number));
    await vi.advanceTimersByTimeAsync(BEAT_EVERY_MS * 2);
    expect(beat).toHaveBeenCalledTimes(3);
    service.onModuleDestroy();
    await vi.advanceTimersByTimeAsync(BEAT_EVERY_MS * 2);
    expect(beat).toHaveBeenCalledTimes(3);
  });

  it('never beats in an API-only process', () => {
    const { service, beat } = setup(false);
    service.onApplicationBootstrap();
    service.onModuleDestroy();
    expect(beat).not.toHaveBeenCalled();
  });
});
