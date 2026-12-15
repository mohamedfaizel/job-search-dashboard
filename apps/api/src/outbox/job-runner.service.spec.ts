import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../prisma/prisma.service';
import { JobRunnerService } from './job-runner.service';

const config = (env: Record<string, string> = {}) =>
  ({ get: (name: string) => env[name] }) as unknown as ConfigService;

describe('JobRunnerService', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('drain() says so when this process runs no BullMQ workers', async () => {
    const runner = new JobRunnerService({} as PrismaService, config());
    await expect(runner.drain()).rejects.toThrow(/no BullMQ workers/);
  });

  it('keeps going when a sweep fails (the next one tries again), and stops on close', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const prisma = {
      $queryRaw: () => Promise.reject(new Error('database not reachable')),
    } as unknown as PrismaService;
    const runner = new JobRunnerService(prisma, config());
    runner.onApplicationBootstrap();
    expect(runner.started).toBe(true);
    await vi.waitFor(() => {
      expect(warn).toHaveBeenCalledWith(expect.stringMatching(/sweep failed: database not/));
    });
    await runner.onModuleDestroy();
  });

  it('does not sweep in an api process', () => {
    const runner = new JobRunnerService({} as PrismaService, config({ RUN_MODE: 'api' }));
    runner.onApplicationBootstrap();
    expect(runner.started).toBe(false);
  });
});
