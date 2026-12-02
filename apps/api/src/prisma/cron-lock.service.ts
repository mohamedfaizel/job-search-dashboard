import type { OnModuleDestroy } from '@nestjs/common';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { getErrorMessage } from '../common/errors';
import { PrismaClient } from '../generated/prisma/client';

/** Long enough for the slowest cron job (the nightly still-open check). */
const DEFAULT_HOLD_MS = 6 * 60 * 60 * 1000;
/** Locks are taken in their own small pool, so they never use up the API's connections. */
const LOCK_POOL_SIZE = 10;

/**
 * Runs a cron job only where no other copy of it is running: in this process or in any other
 * process using the same database (a second API, a worker). It uses a PostgreSQL advisory lock
 * that belongs to one open transaction. The lock ends when the job ends, and also when the
 * process dies, because PostgreSQL drops it with the connection. So it never needs cleaning up.
 */
@Injectable()
export class CronLockService implements OnModuleDestroy {
  private readonly logger = new Logger(CronLockService.name);
  private readonly client: PrismaClient;

  constructor(config: ConfigService) {
    this.client = new PrismaClient({
      adapter: new PrismaPg({
        connectionString: config.getOrThrow<string>('DATABASE_URL'),
        max: LOCK_POOL_SIZE,
      }),
    });
  }

  /**
   * Runs `job` while holding the lock called `name`. Returns false, without running it, when
   * another copy holds the lock (or the lock could not be taken). Errors of `job` are passed on.
   */
  async runExclusive(
    name: string,
    job: () => Promise<unknown>,
    holdMs = DEFAULT_HOLD_MS,
  ): Promise<boolean> {
    // An object, so the check after the transaction sees what the callback set.
    const state = { started: false };
    try {
      await this.client.$transaction(
        async (tx) => {
          const [row] = await tx.$queryRaw<{ locked: boolean }[]>`
            SELECT pg_try_advisory_xact_lock(hashtext(${`jobsearch:${name}`})) AS locked`;
          if (!row?.locked) return;
          state.started = true;
          // The job uses the normal database client; this transaction only holds the lock.
          await job();
        },
        { maxWait: 5_000, timeout: holdMs },
      );
    } catch (error) {
      if (state.started) throw error;
      this.logger.warn(`Could not take the "${name}" lock: ${getErrorMessage(error)}`);
    }
    return state.started;
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.$disconnect();
  }
}
