import type { OnApplicationBootstrap, OnModuleInit } from '@nestjs/common';
import { Injectable, Logger } from '@nestjs/common';
import type { BackgroundJob, JobMatch } from '../generated/prisma/client';
import { JobMatchStatus } from '../generated/prisma/enums';
import { ownerOf } from '../outbox/job-owner';
import { JobRunnerService } from '../outbox/job-runner.service';
import { OutboxService } from '../outbox/outbox.service';
import type { JobResult } from '../outbox/outbox.types';
import { PrismaService } from '../prisma/prisma.service';
import { describeError, describeRunError, ResumeMatcherClient } from './resume-matcher.client';
import type { JobMatchModel } from './resume-matcher.model';
import { RmAiQueue } from './rm-ai-queue';
import { orphanRows, queueRmRun, rmFailure, rmPayload, rmRunActive } from './rm-background';
import { loadRmJobInput, withRmJob } from './rm-job';

export const JOB_MATCH_JOB = 'job-match';
const INTERRUPTED_MESSAGE = 'The API restarted while this match was running. Match again.';
const NO_SCORE_MESSAGE = "Resume-Matcher tailored your resume but couldn't score it. Match again.";

const EMPTY_RESULT = {
  error: null,
  score: null,
  keywordMatchBefore: null,
  keywordMatch: null,
  skillsCoverage: null,
  titleMatch: null,
  sectionCompleteness: null,
  dateConsistency: null,
  missingKeywords: [],
  injectableKeywords: [],
  recommendations: [],
  finishedAt: null,
};

/**
 * Scores your master resume against one job with Resume-Matcher. That takes a minute or two
 * (several AI calls), longer than a browser should wait on one request, so `start` saves a
 * PENDING row and a background job (the outbox) together and returns at once; a runner does the
 * work and the page polls `get` until the row is READY or FAILED. A restart doesn't lose it.
 */
@Injectable()
export class JobMatchService implements OnModuleInit, OnApplicationBootstrap {
  private readonly logger = new Logger(JobMatchService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly client: ResumeMatcherClient,
    private readonly queue: RmAiQueue,
    private readonly outbox: OutboxService,
    private readonly runner: JobRunnerService,
  ) {}

  onModuleInit(): void {
    this.runner.register(JOB_MATCH_JOB, {
      run: (job) => this.run(job),
      onDead: (job) => this.interrupted([{ userId: job.userId ?? 0, jobId: rmPayload(job).jobId }]),
    });
  }

  /** A PENDING row whose job is gone (from before this version, or lost) can't finish. */
  async onApplicationBootstrap(): Promise<void> {
    const pending = await this.prisma.jobMatch.findMany({
      where: { status: JobMatchStatus.PENDING },
      select: { userId: true, jobId: true },
    });
    await this.interrupted(await orphanRows(this.outbox, JOB_MATCH_JOB, pending));
  }

  private async interrupted(rows: { userId: number; jobId: string }[]): Promise<void> {
    for (const { userId, jobId } of rows) {
      await this.prisma.jobMatch.updateMany({
        where: { userId, jobId, status: JobMatchStatus.PENDING },
        data: { status: JobMatchStatus.FAILED, error: INTERRUPTED_MESSAGE, finishedAt: new Date() },
      });
    }
  }

  async get(userId: number, jobId: string): Promise<JobMatchModel | null> {
    const [match, resume] = await Promise.all([
      this.prisma.jobMatch.findUnique({ where: { userId_jobId: { userId, jobId } } }),
      this.prisma.matcherResume.findUnique({ where: { userId }, select: { syncedAt: true } }),
    ]);
    return match ? toModel(match, resume?.syncedAt ?? null) : null;
  }

  async start(userId: number, jobId: string): Promise<JobMatchModel> {
    // A second click while it runs just shows the match that is already going.
    if (await rmRunActive(this.outbox, JOB_MATCH_JOB, userId, jobId)) {
      const current = await this.get(userId, jobId);
      if (current) return current;
    }

    // Checked now so the page can say what is missing (the key first); the run reads them again.
    await this.queue.userAi(userId);
    const [input, previous] = await Promise.all([
      loadRmJobInput(this.prisma, userId, jobId),
      this.prisma.jobMatch.findUnique({ where: { userId_jobId: { userId, jobId } } }),
    ]);

    const data = {
      ...EMPTY_RESULT,
      status: JobMatchStatus.PENDING,
      resumeFileName: input.resumeFileName,
      startedAt: new Date(),
    };
    // The request returns now; the runner does the match and the page polls for the result.
    // Not queued when a run started meanwhile: then the row shows that run.
    await queueRmRun(
      this.prisma,
      this.outbox,
      JOB_MATCH_JOB,
      userId,
      { jobId, rmJobId: previous?.rmJobId ?? null },
      (tx) =>
        tx.jobMatch.upsert({
          where: { userId_jobId: { userId, jobId } },
          create: { userId, jobId, ...data },
          update: data,
        }),
    );
    const match = await this.prisma.jobMatch.findUniqueOrThrow({
      where: { userId_jobId: { userId, jobId } },
    });
    return toModel(match, input.resumeSyncedAt);
  }

  /**
   * The background job. Every final outcome, good or bad, ends up on the row; only a transient
   * failure is thrown, to be tried once more (see rmFailure). Safe to repeat: a second run scores
   * again and saves the same kind of result.
   */
  private async run(job: BackgroundJob): Promise<JobResult | undefined> {
    const userId = ownerOf(job);
    const { jobId, rmJobId } = rmPayload(job);
    // Reusing Resume-Matcher's copy of the job saves extracting its keywords again.
    const ref = { rmJobId: rmJobId ?? null };
    try {
      const [ai, input] = await Promise.all([
        this.queue.userAi(userId),
        loadRmJobInput(this.prisma, userId, jobId),
      ]);
      const preview = await this.queue.run(ai, () =>
        withRmJob(this.client, input, ref, (id) =>
          this.client.improvePreview(input.rmResumeId, id),
        ),
      );
      const ats = preview.data.ats_score;
      if (!ats) throw new Error(NO_SCORE_MESSAGE);
      await this.save(userId, jobId, {
        status: JobMatchStatus.READY,
        rmJobId: ref.rmJobId,
        score: ats.overall_score,
        keywordMatchBefore: preview.data.refinement_stats?.initial_match_percentage ?? null,
        keywordMatch: ats.sub_scores.keyword_match,
        skillsCoverage: ats.sub_scores.skills_coverage,
        titleMatch: ats.sub_scores.title_match,
        sectionCompleteness: ats.sub_scores.section_completeness,
        dateConsistency: ats.sub_scores.date_consistency,
        missingKeywords: ats.missing_keywords,
        injectableKeywords: ats.injectable_keywords,
        recommendations: ats.recommendations,
      });
      return undefined;
    } catch (error) {
      this.logger.warn(`Match ${userId}:${jobId} failed: ${describeError(error)}`);
      return rmFailure(job, error, () =>
        this.save(userId, jobId, {
          status: JobMatchStatus.FAILED,
          rmJobId: ref.rmJobId,
          error: describeRunError(error),
        }).catch((e: unknown) => {
          // The job or user was deleted meanwhile; there is nothing left to update.
          this.logger.warn(`Could not save match ${userId}:${jobId}: ${describeError(e)}`);
        }),
      );
    }
  }

  private async save(
    userId: number,
    jobId: string,
    data: Partial<Omit<JobMatch, 'userId' | 'jobId'>>,
  ): Promise<void> {
    await this.prisma.jobMatch.update({
      where: { userId_jobId: { userId, jobId } },
      data: { ...data, finishedAt: new Date() },
    });
  }
}

function toModel(match: JobMatch, resumeSyncedAt: Date | null): JobMatchModel {
  return {
    jobId: match.jobId,
    status: match.status,
    error: match.error,
    score: match.score,
    keywordMatchBefore: match.keywordMatchBefore,
    keywordMatch: match.keywordMatch,
    skillsCoverage: match.skillsCoverage,
    titleMatch: match.titleMatch,
    sectionCompleteness: match.sectionCompleteness,
    dateConsistency: match.dateConsistency,
    missingKeywords: match.missingKeywords,
    injectableKeywords: match.injectableKeywords,
    recommendations: match.recommendations,
    resumeFileName: match.resumeFileName,
    startedAt: match.startedAt,
    finishedAt: match.finishedAt,
    outdated: resumeSyncedAt !== null && resumeSyncedAt > match.startedAt,
  };
}
