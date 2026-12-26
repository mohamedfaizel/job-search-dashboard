import { randomUUID } from 'node:crypto';
import type { OnModuleInit } from '@nestjs/common';
import { Injectable, Logger } from '@nestjs/common';
import type { AiChoice, AiChoices, BackupReason } from '../api-keys/ai-backup';
import { completeWithBackup } from '../api-keys/ai-backup';
import {
  type CallCost as KitCost,
  centsIn,
  costOf,
  currencyFor,
  savedPercent,
  summedCost,
} from '../api-keys/ai-cost';
import type { AiUsage } from '../api-keys/ai-providers';
import { AiCallError, completeWithUsage } from '../api-keys/ai-providers';
import { ApiKeysService } from '../api-keys/api-keys.service';
import { getErrorMessage } from '../common/errors';
import type { BackgroundJob, Prisma } from '../generated/prisma/client';
import { AiProvider, BackgroundJobStatus } from '../generated/prisma/enums';
import { InsightsService } from '../insights/insights.service';
import { ALL_KIT_PARTS, type KitParts } from '../insights/prompt';
import { LivenessService } from '../liveness/liveness.service';
import { NotificationsService, TOP_JOBS } from '../notifications/notifications.service';
import { ownerOf } from '../outbox/job-owner';
import { JobRunnerService } from '../outbox/job-runner.service';
import { OutboxService } from '../outbox/outbox.service';
import type { JobContext, JobResult } from '../outbox/outbox.types';
import { PrismaService } from '../prisma/prisma.service';
import { RewriteService } from '../rewrite/rewrite.service';
import { failureCause } from './failure-cause';
import { buildImprovePrompt, honestMissing, MAX_IMPROVE_ROUNDS } from './improve';

export const KITS_READY = 'KITS_READY';
/** The background job that writes one user's kits (see queue). */
export const APPLY_KITS_JOB = 'apply-kits';
export const KITS_FAILED = 'KITS_FAILED';

/**
 * A whole kit (resume, cover letter, form answers, check) is long: room for all of it, also for
 * the part Gemini spends thinking.
 */
const KIT_MAX_TOKENS = 16_000;
/** Writing that much takes a while; one job may take up to this long. */
const KIT_TIMEOUT_MS = 5 * 60 * 1000;
/** An improve round replies with the resume only. */
const IMPROVE_MAX_TOKENS = 6_000;
/** The prompt says this when there is no resume to tailor. */
const NO_RESUME = 'I have not added my resume here yet';

/** Your AI provider, its saved key and model. */
/** Your target score, and the facts an improve round may use. */
interface Goal {
  target: number;
  master: string;
  languages: string[];
  /** Your currency, for the cost the bell shows. */
  currency: ReturnType<typeof currencyFor>;
}

/** One job to write a kit for, with the kit settings of the saved search that queued it. */
export interface KitJob {
  jobId: string;
  title: string;
  company: string;
  target: number;
  /** The saved search that queued it, so it can show what its last run cost. */
  searchId?: number;
  /** Which parts Claude writes. All of them when not given. */
  parts?: KitParts;
  /** Use your master resume as it is when it already scores at least this. Null = never. */
  masterMin?: number | null;
  /**
   * The resume is your master resume with line changes that pass the fact check ("Rewrite my
   * resume"), not a new one: no improve rounds, no target. Off when not given (the Apply queue).
   */
  rewrite?: boolean;
  /**
   * Write it even when the job already has a saved kit (the Apply queue: a tailored resume alone
   * isn't a reply yet). Without it, a job with a kit is skipped.
   */
  overwrite?: boolean;
  /**
   * Set when it is queued: one per request, so asking again for a job (a new "Write all")
   * writes it again, while a retry of the same request skips it once written.
   */
  requestId?: string;
}

/**
 * Saved on the background job after each kit, and kept across its attempts: the kits this job
 * has written (by requestId), and the one it was writing, with when it started. A retry after a
 * crash skips both (the second only if its kit was saved after it started), so it never pays the
 * AI twice for a kit it already wrote.
 */
interface KitCheckpoint {
  done: string[];
  current: { id: string; at: string } | null;
}

function kitKey(job: KitJob): string {
  return job.requestId ?? job.jobId;
}

/** A job's kit prompt, worked out before the run so jobs that share its first part go together. */
interface Prepared {
  job: KitJob;
  fixed: string;
  text: string;
  /** Your master resume is used as it is; Claude writes only the other parts. */
  master: string | null;
  /** Claude writes nothing (only the master resume was wanted). */
  nothing: boolean;
  /**
   * The master resume this job's kit starts from: the one in the ad's language when you have it,
   * else your main one. Improve rounds take their facts from it.
   */
  source: string;
  /** The master resume goes in first, then it is rewritten line by line (see KitJob.rewrite). */
  rewrite: boolean;
}

export interface KitRunResult {
  written: number;
  failed: number;
  /** Kits written whose resume stayed below your target score (it would need skills you lack). */
  belowTarget: number;
}

/** Why a run stopped before the end, in words the bell can show. Null when it did not stop. */
type StopReason = 'NO_KEY' | 'KEY_REFUSED' | 'NO_RESUME' | null;

/** Where a user's latest run is, so the saved search can show it while it writes and when it is done. */
export interface KitRunStatus {
  running: boolean;
  /** Kits this run tries to write. */
  total: number;
  /** Jobs it has finished (written or failed). */
  done: number;
  written: number;
  failed: number;
  /** Why it stopped early or wrote none: NO_KEY, KEY_REFUSED, NO_RESUME, NONE_WRITTEN. */
  reason: string | null;
  startedAt: Date;
  /** The job whose kit is being written now. */
  jobId: string | null;
  /** Kits that used your master resume as it is. */
  usedMaster: number;
  /** Kits whose resume stayed below your target score. */
  belowTarget: number;
  /** What the run cost so far, in cents of `currency`. Null when the model's price is unknown. */
  costCents: number | null;
  currency: string;
  /** How much the cache saved, in percent of what it would have cost. */
  savedPercent: number;
}

/**
 * Apply kits: right after a saved search runs, its Autopilot (when "Write apply kits" is on)
 * hands over the jobs it queued, and this writes each one's kit (resume, cover letter, form
 * answers) with the user's own Claude, OpenAI, Gemini or Amazon Nova key. It saves each reply as if pasted in the
 * job's Apply tab, so the German level cap and the usual checks apply. It never applies anywhere.
 */
@Injectable()
export class NightlyKitsService implements OnModuleInit {
  private readonly logger = new Logger(NightlyKitsService.name);
  /** The background job of each user's run in this process, to save its progress on. */
  private readonly jobs = new Map<number, JobContext>();
  /** Progress writes of each user, one after the other so the last one wins. */
  private readonly saving = new Map<number, Promise<void>>();
  /** Users whose kits are being written now, so two runs never overlap. */
  private readonly running = new Set<number>();
  /** Jobs handed over while a run was going: that run writes them next. */
  private readonly pending = new Map<number, KitJob[]>();
  /**
   * The run going now in this process, per user (written by track(), saved on the background
   * job as its progress). Removed when the job ends: status() then reads the job, so an API
   * process that never runs kits (RUN_MODE=api) shows the same status as the worker.
   */
  private readonly runs = new Map<number, KitRunStatus>();
  /** Why the last kit of a run failed (a safe code), for the Admin › Queues row. */
  private readonly causes = new Map<number, string>();
  /** What the background job of each user's run has written so far (see KitCheckpoint). */
  private readonly checkpoints = new Map<number, KitCheckpoint>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly insights: InsightsService,
    private readonly apiKeys: ApiKeysService,
    private readonly notifications: NotificationsService,
    private readonly outbox: OutboxService,
    private readonly runner: JobRunnerService,
    private readonly liveness: LivenessService,
    private readonly rewrites: RewriteService,
  ) {}

  onModuleInit(): void {
    this.runner.register(APPLY_KITS_JOB, {
      run: (job, ctx) => this.runJob(job, ctx),
      // Its process stopped twice while writing: say so in the bell instead of trying again.
      // Once per job, even when onDead runs again after a crash.
      onDead: (job) => this.failed(job.userId ?? 0, 'NONE_WRITTEN', 0, `kits-dead:${job.id}`),
    });
  }

  /**
   * Saves these jobs for writing in the background (the outbox), so a restart can't lose them.
   * Jobs handed over while this user's kits wait join the waiting job; while they are being
   * written they wait for the next one. One user's kits are written one run at a time.
   */
  async queue(userId: number, jobs: KitJob[]): Promise<void> {
    if (jobs.length === 0) return;
    const asked = jobs.map((job) => ({ ...job, requestId: randomUUID() }));
    await this.outbox.enqueueOrMerge(
      { kind: APPLY_KITS_JOB, userId, lane: `${APPLY_KITS_JOB}:${userId}`, maxAttempts: 2 },
      (waiting) => {
        const before = (waiting as { jobs?: KitJob[] } | null)?.jobs ?? [];
        // A job asked for again is written with the newest request (and its settings).
        const kept = before.filter((b) => !asked.some((job) => job.jobId === b.jobId));
        return { jobs: [...kept, ...asked] } as unknown as Prisma.InputJsonValue;
      },
    );
  }

  /**
   * The background job. Safe to repeat: writeFor skips jobs that already have a kit, and a retry
   * also skips the kits this job wrote before it stopped, even those the Apply queue asked to
   * overwrite (see KitCheckpoint). A failure the user can't fix by waiting (no key, a refused key,
   * no resume, no kit written) ends the job at once; an unexpected error is tried again.
   */
  private async runJob(job: BackgroundJob, ctx: JobContext): Promise<JobResult | undefined> {
    const userId = ownerOf(job);
    const { jobs } = job.payload as unknown as { jobs: KitJob[] };
    const saved = (job.checkpoint as unknown as KitCheckpoint | null) ?? {
      done: [],
      current: null,
    };
    const skip = await this.alreadyWritten(userId, jobs, saved);
    // A closed ad gets no kit: it would only cost AI money. It also leaves the Apply queue.
    const closed = await this.liveness.closedAmong(
      jobs.filter((kit) => !skip.has(kitKey(kit))).map((kit) => kit.jobId),
    );
    this.jobs.set(userId, ctx);
    this.checkpoints.set(userId, { done: [...saved.done], current: null });
    try {
      const result = await this.writeFor(
        userId,
        jobs.filter((kit) => !skip.has(kitKey(kit)) && !closed.has(kit.jobId)),
        true,
      );
      return this.outcome(userId, result);
    } finally {
      await this.saving.get(userId);
      // Nothing of this run stays in this process's memory: its status is on the background
      // job (progress), where every API copy and worker reads it (status()).
      this.jobs.delete(userId);
      this.checkpoints.delete(userId);
      this.saving.delete(userId);
      this.runs.delete(userId);
      this.causes.delete(userId);
    }
  }

  /**
   * The kits an earlier attempt of this job wrote: the finished ones, and the one it was writing
   * when it stopped if its kit was saved after that started.
   */
  private async alreadyWritten(
    userId: number,
    jobs: KitJob[],
    saved: KitCheckpoint,
  ): Promise<Set<string>> {
    const skip = new Set(saved.done);
    const current = saved.current;
    const job = current && jobs.find((kit) => kitKey(kit) === current.id);
    if (current && job) {
      const kit = await this.prisma.jobResume.findUnique({
        where: { userId_jobId: { userId, jobId: job.jobId } },
        select: { updatedAt: true },
      });
      if (kit && kit.updatedAt >= new Date(current.at)) skip.add(current.id);
    }
    return skip;
  }

  /**
   * Saves on the background job that this kit is being written (`written` false) or is written.
   * Returns false when another process took the job over: this run stops then.
   */
  private async mark(userId: number, job: KitJob, written: boolean): Promise<boolean> {
    const ctx = this.jobs.get(userId);
    const checkpoint = this.checkpoints.get(userId);
    if (!ctx || !checkpoint) return true;
    if (written) {
      checkpoint.done.push(kitKey(job));
      checkpoint.current = null;
    } else {
      checkpoint.current = { id: kitKey(job), at: new Date().toISOString() };
    }
    return ctx.checkpoint(checkpoint as unknown as Prisma.InputJsonValue);
  }

  /** How the job ended, from what the run wrote and why it stopped (the bell already says it). */
  private outcome(userId: number, result: KitRunResult | null): JobResult | undefined {
    const reason = this.runs.get(userId)?.reason ?? null;
    if (!result || result.written === 0) {
      const cause = this.causes.get(userId);
      // The cause comes first: Admin › Queues shows the first code in this text.
      if (!reason) return undefined;
      return {
        status: 'failed',
        error: cause
          ? `${cause}: no apply kit written (${reason})`
          : `No apply kit written: ${reason}`,
      };
    }
    if (result.failed === 0 && !reason) return undefined;
    const tried = result.written + result.failed;
    const why = reason ? ` (${reason})` : '';
    return {
      status: 'partial',
      note: `${String(result.written)} of ${String(tried)} apply kits written${why}`,
    };
  }

  /**
   * Writes the kits of these jobs (the ones without a kit yet) and tells the user in the bell.
   * When a run is already going for this user, the jobs join it and this returns null at once.
   * Never throws, unless `rethrow`: the background job passes an unexpected error on, so the
   * runner tries again (the bell then says it failed only when it gives up).
   */
  async writeFor(userId: number, jobs: KitJob[], rethrow = false): Promise<KitRunResult | null> {
    const waiting = this.pending.get(userId) ?? [];
    for (const job of jobs) {
      if (!waiting.some((w) => w.jobId === job.jobId)) waiting.push(job);
    }
    this.pending.set(userId, waiting);
    if (this.running.has(userId)) {
      this.track(userId, { total: (this.runs.get(userId)?.total ?? 0) + jobs.length });
      return null;
    }
    this.running.add(userId);
    this.runs.set(userId, { ...this.fresh(), total: waiting.length });
    const sum: KitRunResult = { written: 0, failed: 0, belowTarget: 0 };
    let wrote = false;
    try {
      // Jobs handed over while writing are written in the same run.
      for (let next = this.take(userId); next.length > 0; next = this.take(userId)) {
        const result = await this.write(userId, next);
        if (!result) continue;
        wrote = true;
        sum.written += result.written;
        sum.failed += result.failed;
        sum.belowTarget += result.belowTarget;
      }
      return wrote ? sum : null;
    } catch (error) {
      this.logger.warn(`Apply kits for user ${String(userId)} failed: ${getErrorMessage(error)}`);
      this.pending.delete(userId);
      if (rethrow) throw error;
      // Never silent: the bell and the saved search say it did not work.
      this.track(userId, { reason: 'NONE_WRITTEN' });
      await this.failed(userId, 'NONE_WRITTEN').catch(() => undefined);
      return null;
    } finally {
      this.running.delete(userId);
      this.track(userId, { running: false });
    }
  }

  private take(userId: number): KitJob[] {
    const jobs = this.pending.get(userId) ?? [];
    this.pending.delete(userId);
    return jobs;
  }

  /**
   * Your latest run (running, waiting, or the last finished), or null when there was none. Read
   * from the database, so it is right whichever process writes the kits.
   */
  async status(userId: number): Promise<KitRunStatus | null> {
    const here = this.runs.get(userId);
    if (here?.running) return here;
    const job = await this.outbox.latest(APPLY_KITS_JOB, userId);
    if (!job) return here ?? null;
    // Waiting, or just claimed (it saves its first progress a moment later): running.
    const starting = job.status === BackgroundJobStatus.RUNNING && !job.progress;
    if (job.status === BackgroundJobStatus.QUEUED || starting) {
      const { jobs } = job.payload as unknown as { jobs: KitJob[] };
      return { ...this.fresh(), total: jobs.length, startedAt: job.createdAt };
    }
    if (job.progress) {
      const saved = job.progress as unknown as KitRunStatus & { startedAt: string };
      return {
        ...saved,
        startedAt: new Date(saved.startedAt),
        running: job.status === BackgroundJobStatus.RUNNING,
      };
    }
    return here ?? null;
  }

  private fresh(): KitRunStatus {
    return {
      running: true,
      total: 0,
      done: 0,
      written: 0,
      failed: 0,
      reason: null,
      startedAt: new Date(),
      jobId: null,
      usedMaster: 0,
      belowTarget: 0,
      costCents: null,
      currency: 'EUR',
      savedPercent: 0,
    };
  }

  private track(userId: number, change: Partial<KitRunStatus>): void {
    const now = this.runs.get(userId) ?? this.fresh();
    const next = { ...now, ...change };
    this.runs.set(userId, next);
    // Saved on the background job too, so any process (and the page after a restart) sees it.
    const ctx = this.jobs.get(userId);
    if (!ctx) return;
    const previous = this.saving.get(userId) ?? Promise.resolve();
    this.saving.set(
      userId,
      previous
        .then(() => ctx.progress(next as unknown as Prisma.InputJsonValue))
        .catch((error: unknown) => {
          this.logger.warn(`Could not save kit progress: ${getErrorMessage(error)}`);
        }),
    );
  }

  /** Writes one batch of kits and tells the user in the bell. Null when there was nothing to do. */
  private async write(userId: number, jobs: KitJob[]): Promise<KitRunResult | null> {
    const done = await this.prisma.jobResume.findMany({
      where: { userId, jobId: { in: jobs.map((job) => job.jobId) } },
      select: { jobId: true },
    });
    const hasKit = new Set(
      done.map((row) => row.jobId).filter((id) => !jobs.find((j) => j.jobId === id)?.overwrite),
    );
    const waiting = jobs.filter((job) => !hasKit.has(job.jobId));
    // Jobs that already have a kit don't count towards "kit N of M".
    const run = this.runs.get(userId);
    if (run) this.track(userId, { total: Math.max(run.done, run.total - hasKit.size) });
    if (waiting.length === 0) return null;
    let ai = await this.apiKeys.aiChoices(userId);
    if (!ai) {
      this.track(userId, { reason: 'NO_KEY' });
      await this.failed(userId, 'NO_KEY');
      return null;
    }

    const facts = await this.factsFor(userId);
    const prepared = await this.prepare(userId, waiting);
    if (prepared.some((p) => p.text.includes(NO_RESUME) || p.fixed.includes(NO_RESUME))) {
      this.track(userId, { reason: 'NO_RESUME' });
      await this.failed(userId, 'NO_RESUME');
      return { written: 0, failed: 0, belowTarget: 0 };
    }
    // Kits whose first part is the same go one after the other, so Claude's cache (kept about 5
    // minutes) is still there for the next one. A first part used by one kit only isn't cached:
    // keeping it costs a quarter more and nothing reads it again.
    const shared = new Map<string, number>();
    for (const p of prepared) shared.set(p.fixed, (shared.get(p.fixed) ?? 0) + 1);
    prepared.sort((a, b) => (a.fixed < b.fixed ? -1 : a.fixed > b.fixed ? 1 : 0));

    const written: KitJob[] = [];
    // Kits your backup AI wrote, and why it was asked first (for the bell).
    const mainProvider = ai.main.provider;
    let backupUsed = 0;
    let backupAi: string | null = null;
    let backupWhy: BackupReason | null = null;
    let failed = 0;
    let belowTarget = 0;
    let usedMaster = 0;
    // Resumes rewritten line by line, their scores, and the changes the fact check blocked.
    let rewritten = 0;
    let blocked = 0;
    const scores: number[] = [];
    let stop: StopReason = null;
    const spent: { searchId: number | undefined; cost: KitCost | null }[] = [];
    const before = this.runs.get(userId);
    const doneBefore = before?.done ?? 0;
    for (const item of prepared) {
      const { job } = item;
      const goal: Goal = { ...facts, target: job.target };
      // Another process took this job over (this one was too slow): it writes the rest.
      if (!(await this.mark(userId, job, false))) break;
      this.track(userId, { jobId: job.jobId });
      try {
        const cache =
          ai.main.provider === AiProvider.ANTHROPIC && (shared.get(item.fixed) ?? 0) > 1;
        const { score, cost, used, fellBack, changes } = await this.writeOne(
          userId,
          item,
          ai,
          goal,
          cache,
        );
        if (changes) {
          rewritten += 1;
          blocked += changes.blocked;
          if (score !== null) scores.push(score);
        }
        if (used.provider !== mainProvider) {
          backupUsed += 1;
          backupAi ??= used.provider;
          backupWhy ??= fellBack;
        }
        // Your AI is out for today (limit or refused key): the backup writes the rest of this batch,
        // so each kit doesn't first fail on your AI again.
        if (ai.backup && (fellBack === 'DAILY_LIMIT' || fellBack === 'KEY_REFUSED')) {
          ai = { main: ai.backup, backup: null };
        }
        if (score !== null && score < goal.target && !item.master) belowTarget += 1;
        if (item.master && !changes) usedMaster += 1;
        spent.push({ searchId: job.searchId, cost });
        written.push(job);
        const sofar = summedCost(spent.map((s) => s.cost));
        this.track(userId, {
          done: doneBefore + written.length + failed,
          written: (before?.written ?? 0) + written.length,
          usedMaster: (before?.usedMaster ?? 0) + usedMaster,
          belowTarget: (before?.belowTarget ?? 0) + belowTarget,
          currency: facts.currency,
          ...(sofar
            ? {
                costCents: (before?.costCents ?? 0) + centsIn(sofar.costMicroUsd, facts.currency),
                savedPercent: savedPercent(sofar),
              }
            : {}),
        });
      } catch (error) {
        if (error instanceof AiCallError && error.cause === 'KEY_REFUSED') {
          stop = 'KEY_REFUSED';
          break;
        }
        failed += 1;
        const cause = failureCause(ai.main.provider, error);
        if (cause) this.causes.set(userId, cause);
        this.track(userId, {
          done: doneBefore + written.length + failed,
          failed: (before?.failed ?? 0) + failed,
        });
        this.logger.warn(
          `Kit for ${String(userId)}:${job.jobId} failed: ${getErrorMessage(error)}`,
        );
      }
      if (written.at(-1) === job && !(await this.mark(userId, job, true))) break;
    }

    this.track(userId, {
      jobId: null,
      reason: written.length === 0 ? (stop ?? 'NONE_WRITTEN') : stop,
    });
    await this.saveLastRuns(spent);
    if (written.length === 0) {
      await this.failed(userId, stop ?? 'NONE_WRITTEN', failed);
    } else {
      const fits = await this.prisma.jobFit.findMany({
        where: { userId, jobId: { in: written.map((job) => job.jobId) } },
        select: { jobId: true, score: true },
      });
      const fitOf = new Map(fits.map((row) => [row.jobId, row.score]));
      const money = summedCost(spent.map((s) => s.cost));
      await this.notifications.push(userId, KITS_READY, {
        searchName: '',
        count: written.length,
        fitMin: 0,
        jobs: written.slice(0, TOP_JOBS).map((job) => ({
          id: job.jobId,
          title: job.title,
          company: job.company,
          fit: fitOf.get(job.jobId) ?? 0,
        })),
        failed,
        belowTarget,
        target: Math.max(...written.map((job) => job.target)),
        usedMaster,
        ...(rewritten > 0
          ? {
              rewritten,
              blocked,
              ...(scores.length > 0
                ? { avgScore: Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) }
                : {}),
            }
          : {}),
        ...(money
          ? {
              costCents: centsIn(money.costMicroUsd, facts.currency),
              savedPercent: savedPercent(money),
              currency: facts.currency,
            }
          : {}),
        ...(stop ? { reason: stop } : {}),
        ...(backupUsed > 0
          ? {
              backupUsed,
              mainAi: mainProvider,
              ...(backupAi ? { backupAi } : {}),
              ...(backupWhy ? { backupReason: backupWhy } : {}),
            }
          : {}),
      });
    }
    return { written: written.length, failed, belowTarget };
  }

  /**
   * Works out each job's kit prompt, and whether your master resume can be used as it is: when
   * the search says so and it already scores at least the search's "use master resume" score, or
   * when the search doesn't write resumes at all.
   */
  private async prepare(userId: number, jobs: KitJob[]): Promise<Prepared[]> {
    const out: Prepared[] = [];
    for (const job of jobs) {
      const wanted = job.parts ?? ALL_KIT_PARTS;
      const first = await this.insights.kitPrompt(userId, job.jobId, wanted);
      const fits =
        job.masterMin != null && first.masterScore !== null && first.masterScore >= job.masterMin;
      // Rewrite: the AI writes the other parts here, and the resume is rewritten after.
      const rewrite =
        wanted.resume &&
        !fits &&
        job.rewrite === true &&
        (await this.rewrites.canRewrite(userId, job.jobId));
      const useMaster = wanted.resume ? fits || rewrite : true;
      const parts: KitParts = { ...wanted, resume: !useMaster };
      const prompt = useMaster ? await this.insights.kitPrompt(userId, job.jobId, parts) : first;
      out.push({
        job,
        fixed: prompt.fixed,
        text: prompt.job,
        master: useMaster ? first.master : null,
        nothing: useMaster && !parts.cover && !parts.answers,
        source: first.master,
        rewrite,
      });
    }
    return out;
  }

  /** Each saved search shows what its latest kits run cost. */
  private async saveLastRuns(
    spent: { searchId: number | undefined; cost: KitCost | null }[],
  ): Promise<void> {
    const bySearch = new Map<number, (KitCost | null)[]>();
    for (const { searchId, cost } of spent) {
      if (searchId === undefined) continue;
      bySearch.set(searchId, [...(bySearch.get(searchId) ?? []), cost]);
    }
    for (const [id, costs] of bySearch) {
      const money = summedCost(costs);
      await this.prisma.savedSearch
        .update({
          where: { id },
          data: {
            lastKitRun: {
              at: new Date().toISOString(),
              kits: costs.length,
              costMicroUsd: money?.costMicroUsd ?? null,
              savedMicroUsd: money?.savedMicroUsd ?? null,
            },
          },
        })
        .catch(() => undefined);
    }
  }

  /** The facts an improve round may use: your master resume and languages. */
  private async factsFor(userId: number): Promise<Omit<Goal, 'target'>> {
    const profile = await this.prisma.profile.findUnique({
      where: { userId },
      select: { resumeText: true, languages: true, address: true },
    });
    return {
      master: profile?.resumeText ?? '',
      languages: profile?.languages ?? [],
      currency: currencyFor(profile?.address ?? ''),
    };
  }

  /**
   * Writes one job's kit, then improves its resume while it scores below your target: at most
   * MAX_IMPROVE_ROUNDS more calls, each only adding terms you really have. A round that scores
   * lower is undone. With your master resume used as it is, Claude writes only the other parts and
   * there is no improve round. Returns the kit's final score and what it cost.
   */
  private async writeOne(
    userId: number,
    item: Prepared,
    ai: AiChoices,
    goal: Goal,
    cache: boolean,
  ): Promise<{
    score: number | null;
    cost: KitCost | null;
    used: AiChoice;
    fellBack: BackupReason | null;
    /** Rewrite: how many line changes were kept and how many the fact check blocked. */
    changes: { kept: number; blocked: number } | null;
  }> {
    const { job } = item;
    const calls: AiUsage[] = [];
    let reply = '';
    // The AI that writes the kit also does its improve rounds.
    let used = ai.main;
    let fellBack: BackupReason | null = null;
    if (!item.nothing) {
      const answer = await completeWithBackup(
        ai,
        { start: item.fixed, job: item.text, cache },
        { maxTokens: KIT_MAX_TOKENS, timeoutMs: KIT_TIMEOUT_MS },
      );
      calls.push(answer.usage);
      reply = answer.text;
      used = answer.used;
      fellBack = answer.fellBack;
    }
    // Your master resume goes in as the kit's resume, so the kit is complete and scored.
    if (item.master !== null) reply = `=== RESUME ===\n${item.master}\n${reply}`;
    let insights = await this.insights.saveJobResume(userId, job.jobId, reply);
    let changes: { kept: number; blocked: number } | null = null;
    if (item.rewrite) {
      try {
        const done = await this.rewrites.rewriteWith(userId, job.jobId, {
          main: used,
          backup: ai.backup,
        });
        calls.push(done.usage);
        used = done.used;
        insights = await this.insights.forJob(userId, job.jobId);
        changes = {
          kept: done.rewrite.changes.filter((c) => c.keep && !c.blocked).length,
          blocked: done.rewrite.changes.filter((c) => c.blocked).length,
        };
      } catch (error) {
        // A refused key stops the run; anything else keeps your master resume for this job.
        if (error instanceof AiCallError && error.cause === 'KEY_REFUSED') throw error;
        this.logger.warn(
          `Rewriting the resume for ${String(userId)}:${job.jobId} failed: ${getErrorMessage(error)}`,
        );
      }
    }
    try {
      for (let round = 0; item.master === null && round < MAX_IMPROVE_ROUNDS; round += 1) {
        const kit = insights.jobResume;
        if (!kit || kit.score === null || kit.score >= goal.target) break;
        const terms = honestMissing([...insights.skills, ...insights.keywords], kit.stillMissing);
        // Nothing left that you really have: this is the best honest score.
        if (terms.length === 0) break;
        const better = await completeWithUsage(
          used.provider,
          used.key,
          used.model,
          buildImprovePrompt({
            title: job.title,
            company: job.company,
            resume: kit.text,
            score: kit.score,
            target: goal.target,
            terms,
            master: item.source.trim() ? item.source : goal.master,
            languages: goal.languages,
          }),
          { maxTokens: IMPROVE_MAX_TOKENS, timeoutMs: KIT_TIMEOUT_MS },
        );
        calls.push(better.usage);
        const next = await this.insights.saveJobResume(userId, job.jobId, better.text);
        if ((next.jobResume?.score ?? 0) < kit.score) {
          // Worse than before: keep the earlier resume and stop.
          insights = await this.insights.saveJobResume(userId, job.jobId, kit.text);
          break;
        }
        insights = next;
      }
    } catch (error) {
      // The kit is written; only the extra round failed. Its score is what it is.
      this.logger.warn(
        `Improving the kit for ${String(userId)}:${job.jobId} failed: ${getErrorMessage(error)}`,
      );
    }
    const cost = costOf(used.model, calls);
    await this.prisma.jobResume.updateMany({
      where: { userId, jobId: job.jobId },
      data: {
        usedMaster: item.master !== null && changes === null,
        costMicroUsd: cost?.costMicroUsd ?? null,
        savedMicroUsd: cost?.savedMicroUsd ?? null,
      },
    });
    return { score: insights.jobResume?.score ?? null, cost, used, fellBack, changes };
  }

  private async failed(
    userId: number,
    reason: string,
    failed = 0,
    dedupeKey?: string,
  ): Promise<void> {
    await this.notifications.push(
      userId,
      KITS_FAILED,
      { searchName: '', count: 0, fitMin: 0, jobs: [], failed, reason },
      dedupeKey,
    );
  }
}
