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
}

/** What a handler gets while it runs. */
export interface JobContext {
  /** Saves how far it got, for a page that shows it. Ignored once the lease is lost. */
  progress: (progress: Prisma.InputJsonValue) => Promise<void>;
  /** False once another process took the job over (the lease ran out): stop early if you can. */
  stillOwned: () => boolean;
}

export interface JobHandler {
  /**
   * Does the work. It can run more than once for the same job (after a crash, or a retry after
   * it threw), so it must be safe to repeat: check what is already done before doing it again.
   * A thrown error queues the job again later, until maxAttempts.
   */
  run: (job: BackgroundJob, ctx: JobContext) => Promise<void>;
  /** Called once when the job is given up (DEAD), e.g. to show "failed" on the user's row. */
  onDead?: (job: BackgroundJob) => Promise<void>;
  /** How long a claim lasts without renewal. It is renewed every third of this while running. */
  leaseMs?: number;
}
