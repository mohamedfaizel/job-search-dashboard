import type { BackgroundJob, Prisma } from '../generated/prisma/client';
import type { OutboxService } from '../outbox/outbox.service';
import type { PrismaService } from '../prisma/prisma.service';

/**
 * Resume-Matcher has one AI key for everyone (see RmAiQueue), so all its runs share this lane:
 * one at a time, in every process.
 */
export const RM_LANE = 'resume-matcher';
/** A run whose process stopped is tried once more; after that its row shows FAILED. */
const RM_ATTEMPTS = 2;

/** What a queued Resume-Matcher run needs. Ids only: texts and keys are read when it runs. */
export interface RmPayload {
  jobId: string;
  /** Resume-Matcher's copy of the job, to reuse. */
  rmJobId?: string | null;
  /** The tailored resume this run replaces, deleted when it is done. */
  oldRmResumeId?: string | null;
  /** Which saved reply this check belongs to (ISO time). */
  startedAt?: string;
}

/** At most one waiting or running job per kind, user and job. */
export function rmKey(kind: string, userId: number, jobId: string): string {
  return `${kind}:${userId}:${jobId}`;
}

export function rmPayload(job: BackgroundJob): RmPayload {
  return job.payload as unknown as RmPayload;
}

/** True while a run of this kind is queued or running for the user's job. */
export async function rmRunActive(
  outbox: OutboxService,
  kind: string,
  userId: number,
  jobId: string,
): Promise<boolean> {
  const key = rmKey(kind, userId, jobId);
  return (await outbox.activeKeys([key])).has(key);
}

/**
 * Saves the run in the outbox together with its PENDING row (`markPending`): both or neither.
 * Returns false, and changes nothing, when a run for this job is already queued or running.
 */
export async function queueRmRun(
  prisma: PrismaService,
  outbox: OutboxService,
  kind: string,
  userId: number,
  payload: RmPayload & Prisma.InputJsonObject,
  markPending: (tx: Prisma.TransactionClient) => Promise<unknown>,
): Promise<boolean> {
  const queued = await prisma.$transaction(async (tx) => {
    const saved = await outbox.enqueue(
      {
        kind,
        userId,
        payload,
        lane: RM_LANE,
        dedupeKey: rmKey(kind, userId, payload.jobId),
        maxAttempts: RM_ATTEMPTS,
      },
      tx,
    );
    if (saved) await markPending(tx);
    return saved;
  });
  if (queued) outbox.nudge();
  return queued;
}

/**
 * The PENDING rows that no queued or running job will finish: left from before this version
 * (runs then lived in memory) or by a job that was lost. Safe with several processes, because a
 * PENDING row and its job are always saved together.
 */
export async function orphanRows<T extends { userId: number; jobId: string }>(
  outbox: OutboxService,
  kind: string,
  rows: T[],
): Promise<T[]> {
  const active = await outbox.activeKeys(rows.map((r) => rmKey(kind, r.userId, r.jobId)));
  return rows.filter((r) => !active.has(rmKey(kind, r.userId, r.jobId)));
}
