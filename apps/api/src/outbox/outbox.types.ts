import type { BackgroundJob, Prisma } from '../generated/prisma/client';

/** A job to save in the outbox. */
export interface EnqueueInput {
  /** Which registered handler runs it. */
  kind: string;
  userId?: number | null;
  /** The handler's input. Never put a secret here: handlers read keys when they run. */
  payload?: Prisma.InputJsonValue;
  /** Jobs with the same lane run one at a time, in every process. */
  lane?: string | null;
  /** At most one QUEUED or RUNNING job per key. Enqueueing a second one does nothing. */
  dedupeKey?: string | null;
  /** How many times it may start (a crash or a thrown error counts). Default 3. */
  maxAttempts?: number;
  runAt?: Date;
  /** 1 = someone clicked (default), 5 = follow-ups, 10 = night runs and batches. */
  priority?: number;
}

/** What a handler gets while it runs. */
export interface JobContext {
  /** Saves how far it got, for a page that shows it. Ignored once the lease is lost. */
  progress: (progress: Prisma.InputJsonValue) => Promise<void>;
  /**
   * Saves what is already done, so a later attempt of this job (after a crash) can skip it. It
   * is kept on the job across attempts (`job.checkpoint`). Returns false, and saves nothing,
   * when this process no longer owns the job.
   */
  checkpoint: (checkpoint: Prisma.InputJsonValue) => Promise<boolean>;
  /** False once another process took the job over (the lease ran out): stop early if you can. */
  stillOwned: () => boolean;
}

/**
 * How a run ended, when it did not simply succeed. A handler that records the outcome on its own
 * rows (the user sees "failed" there) returns it, so the job doesn't show DONE.
 * - `partial`: some of the work failed and is shown to the user; the job ends DONE with a note.
 * - `failed`: nothing more to do (a missing key, a refused key, no resume ...): the job ends DEAD
 *   at once, without retries and without onDead, because the user already sees the failure.
 */
export type JobResult = { status: 'partial'; note: string } | { status: 'failed'; error: string };

/**
 * Thrown by a handler for a failure that trying again can't fix: the job ends DEAD at once and
 * onDead runs (it records the failure for the user).
 */
export class PermanentJobError extends Error {}

export interface JobHandler {
  /**
   * Does the work. It can run more than once for the same job (after a crash, or a retry after
   * it threw), so it must be safe to repeat: check what is already done before doing it again.
   * A thrown error queues the job again later, until maxAttempts (a PermanentJobError ends it at
   * once). Returning nothing means it succeeded.
   */
  run: (job: BackgroundJob, ctx: JobContext) => Promise<JobResult | undefined>;
  /**
   * Runs when the job is given up (DEAD) without a recorded outcome, e.g. to show "failed" on
   * the user's row. At least once: a crash in the middle runs it again later, so it must be safe
   * to repeat.
   */
  onDead?: (job: BackgroundJob) => Promise<void>;
  /** How long a claim lasts without renewal. It is renewed every third of this while running. */
  leaseMs?: number;
}
