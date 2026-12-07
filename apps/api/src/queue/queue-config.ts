import { RM_LANE } from '../resume-matcher/rm-background';

/** Which runner takes jobs from the outbox: the Postgres poller (today) or BullMQ on Redis. */
export type QueueDriver = 'postgres' | 'bullmq';

/** QUEUE_DRIVER, default postgres until the cut-over (design v4, PR 4). */
export function queueDriver(env: NodeJS.ProcessEnv = process.env): QueueDriver {
  const value = (env['QUEUE_DRIVER'] ?? '').trim().toLowerCase();
  if (value === '' || value === 'postgres') return 'postgres';
  if (value === 'bullmq') return 'bullmq';
  throw new Error('QUEUE_DRIVER must be postgres or bullmq');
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
