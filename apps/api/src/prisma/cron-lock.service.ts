import type { OnModuleDestroy } from '@nestjs/common';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { getErrorMessage } from '../common/errors';
import { PrismaClient } from '../generated/prisma/client';

/**
 * The longest time Node can wait (about 24.8 days). Used as the lock transaction's timeout, so
 * in practice it never ends a lock while its job runs: the lock lasts exactly as long as the job.
 */
const NO_TIMEOUT_MS = 2_147_483_647;
/** How often the lock's connection is checked while the job runs. */
const HEARTBEAT_MS = 30_000;
/** Locks are taken in their own small pool, so they never use up the API's connections. */
const LOCK_POOL_SIZE = 10;

/**
 * Runs a cron job only where no other copy of it is running: in this process or in any other
 * process using the same database (a second API, a worker). It uses a PostgreSQL advisory lock
 * that belongs to one open transaction. The lock ends when the job ends, and also when the
 * process dies, because PostgreSQL drops it with the connection. So it never needs cleaning up.
 *
 * The lock has no time limit: the transaction stays open (and is checked every HEARTBEAT_MS)
 * until the job ends. If the lock's connection is lost while the job runs, PostgreSQL has let
 * go of the lock, so another process may start the job: the job's `signal` is aborted then, so
 * it can stop at its next safe point. The jobs also book their work conditionally, so two copies
 * never send the same thing twice.
 */
@Injectable()
export class CronLockService implements OnModuleDestroy {
  private readonly logger = new Logger(CronLockService.name);
  private readonly client: PrismaClient;
  /** How often the lock's connection is checked (tests use a short one). */
  heartbeatMs = HEARTBEAT_MS;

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
   * `signal` is aborted when the lock was lost while the job still runs.
   */
  async runExclusive(
    name: string,
    job: (signal: AbortSignal) => Promise<unknown>,
  ): Promise<boolean> {
    // An object, so the check after the transaction sees what the callback set.
    const state = { started: false };
    const lost = new AbortController();
    try {
      await this.client.$transaction(
        async (tx) => {
          const [row] = await tx.$queryRaw<{ locked: boolean }[]>`
            SELECT pg_try_advisory_xact_lock(hashtext(${`jobsearch:${name}`})) AS locked`;
          if (!row?.locked) return;
          // A server setting must not end this transaction while it waits for the job.
          await tx.$executeRaw`SET LOCAL idle_in_transaction_session_timeout = 0`;
          state.started = true;
          const heartbeat = setInterval(() => {
            tx.$queryRaw`SELECT 1`.catch((error: unknown) => {
              if (lost.signal.aborted) return;
              this.logger.error(`Lost the "${name}" lock: ${getErrorMessage(error)}`);
              lost.abort();
            });
          }, this.heartbeatMs);
          heartbeat.unref();
          try {
            // The job uses the normal database client; this transaction only holds the lock.
            await job(lost.signal);
          } finally {
            clearInterval(heartbeat);
          }
        },
        { maxWait: 5_000, timeout: NO_TIMEOUT_MS },
      );
    } catch (error) {
      if (state.started && !lost.signal.aborted) throw error;
      if (state.started) {
        // The job ended; only closing the lost lock's transaction failed.
        this.logger.warn(`The "${name}" lock ended with: ${getErrorMessage(error)}`);
        return true;
      }
      this.logger.warn(`Could not take the "${name}" lock: ${getErrorMessage(error)}`);
    }
    return state.started;
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.$disconnect();
  }
}
