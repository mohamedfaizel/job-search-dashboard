import { RM_LANE } from '../resume-matcher/rm-background';
import { earlySetting } from '../run-mode';

/**
 * QUEUE_DRIVER is left from the time two engines ran jobs. Only BullMQ is left: no line or
 * `bullmq` is fine. `postgres` stops the start with a clear message, because whoever set it
 * expects to run without Redis, and their jobs would wait with no hint why.
 */
export function checkQueueDriver(
  env: NodeJS.ProcessEnv = process.env,
  files?: readonly string[],
): void {
  const value = (earlySetting('QUEUE_DRIVER', env, files) ?? '').trim().toLowerCase();
  if (value === '' || value === 'bullmq') return;
  throw new Error(
    'QUEUE_DRIVER: the Postgres queue was retired. Remove QUEUE_DRIVER from .env or set it to ' +
      'bullmq, and make sure Redis runs (pnpm db:up).',
  );
}

/** The five queues and how many jobs one worker runs from each at once. */
export const QUEUES = {
  /** Apply kits and people searches: AI calls with the user's own key. Per-user permits. */
  ai: { concurrency: 4 },
  /** Resume-Matcher shares one AI key for everyone: one run at a time in the whole cluster. */
  'resume-matcher': { concurrency: 1, global: 1 },
  /** Imports and mail reading, fanned out per user. */
  sync: { concurrency: 4 },
  /** Gmail sending (PR 6). */
  email: { concurrency: 1 },
  /** Timed tasks, follow-ups and clean-ups. */
  system: { concurrency: 2 },
} as const;

export type QueueName = keyof typeof QUEUES;
export const QUEUE_NAMES = Object.keys(QUEUES) as QueueName[];

/** Job kinds that use the user's AI key: per-user permits and the waiting cap apply. */
const AI_KINDS = new Set(['apply-kits', 'people-search']);

/** Gmail sending (G2): one at a time per worker; the job itself keeps one at a time per user. */
const EMAIL_KINDS = new Set(['gmail-send']);

/** Kinds whose name starts with this are per-user fan-out jobs of a timed task. */
export const FAN_OUT_PREFIX = 'fan-out:';

/** The queue a job goes to. Resume-Matcher runs (their lane) first, then by kind. */
export function queueFor(job: { kind: string; lane: string | null }): QueueName {
  if (job.lane === RM_LANE) return 'resume-matcher';
  if (AI_KINDS.has(job.kind)) return 'ai';
  if (EMAIL_KINDS.has(job.kind)) return 'email';
  if (job.kind.startsWith(FAN_OUT_PREFIX)) return 'sync';
  return 'system';
}

/** True for jobs that count toward a user's AI limits (running and waiting). */
export function isAiJob(job: { kind: string; lane: string | null }): boolean {
  const queue = queueFor(job);
  return queue === 'ai' || queue === 'resume-matcher';
}

/** Kinds that count as AI work, for SQL filters (Resume-Matcher kinds are matched by lane). */
export const AI_KIND_LIST = [...AI_KINDS];

/** BullMQ job ids: the outbox row id, so a second add of the same row does nothing. */
export const bullJobId = (rowId: number) => `bj-${String(rowId)}`;

/** Redis key prefix for BullMQ: the same {jsh} hash tag as the limit keys. */
export const BULL_PREFIX = '{jsh}:bull';

/**
 * A job with no free permit tries again after 3 to 10 seconds, at random, so waiting jobs don't
 * all wake at once. QUEUE_PERMIT_WAIT_MS changes the shortest wait (tests use a short one).
 */
export function permitWaitMs(
  random: () => number = Math.random,
  env: NodeJS.ProcessEnv = process.env,
): number {
  const shortest = Number(env['QUEUE_PERMIT_WAIT_MS']) || 3_000;
  return shortest + Math.floor(random() * shortest * (7 / 3));
}
