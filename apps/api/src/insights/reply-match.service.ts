import type { OnApplicationBootstrap, OnModuleInit } from '@nestjs/common';
import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { apiError } from '../common/api-error';
import { DocumentsService } from '../documents/documents.service';
import type { BackgroundJob } from '../generated/prisma/client';
import { JobMatchStatus } from '../generated/prisma/enums';
import { listedFor } from '../jobs/listed-for';
import { ownerOf } from '../outbox/job-owner';
import { JobRunnerService } from '../outbox/job-runner.service';
import { OutboxService } from '../outbox/outbox.service';
import type { JobResult } from '../outbox/outbox.types';
import { PrismaService } from '../prisma/prisma.service';
import {
  describeError,
  describeRunError,
  ResumeMatcherClient,
} from '../resume-matcher/resume-matcher.client';
import { RmAiQueue } from '../resume-matcher/rm-ai-queue';
import {
  orphanRows,
  queueRmRun,
  rmFailure,
  rmPayload,
  rmRunActive,
} from '../resume-matcher/rm-background';

export const REPLY_MATCH_JOB = 'reply-match';

const INTERRUPTED_MESSAGE = 'The API restarted while this check was running. Check again.';
const NOT_READ_MESSAGE =
  "Resume-Matcher got the PDF, but its AI couldn't read it. Check the key with Test AI connection on My profile, then try again.";
const NO_SCORE_MESSAGE = "Resume-Matcher couldn't score this resume. Check again.";

/**
 * Scores the resume Claude wrote for a job with Resume-Matcher, the way "AI match" scores your
 * master resume. The saved resume is made into a PDF, sent over as a temporary resume, scored,
 * and deleted again (Resume-Matcher keeps at most 5 master resumes). It takes a minute or two,
 * so `start` saves a background job and returns at once; the page polls until the row is READY
 * or FAILED.
 */
@Injectable()
export class ReplyMatchService implements OnModuleInit, OnApplicationBootstrap {
  private readonly logger = new Logger(ReplyMatchService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly client: ResumeMatcherClient,
    private readonly documents: DocumentsService,
    private readonly queue: RmAiQueue,
    private readonly outbox: OutboxService,
    private readonly runner: JobRunnerService,
  ) {}

  onModuleInit(): void {
    this.runner.register(REPLY_MATCH_JOB, {
      run: (job) => this.run(job),
      onDead: (job) => this.interrupted([{ userId: job.userId ?? 0, jobId: rmPayload(job).jobId }]),
    });
  }

  /** A PENDING row whose job is gone (from before this version, or lost) can't finish. */
  async onApplicationBootstrap(): Promise<void> {
    const pending = await this.prisma.jobResume.findMany({
      where: { aiStatus: JobMatchStatus.PENDING },
      select: { userId: true, jobId: true },
    });
    await this.interrupted(await orphanRows(this.outbox, REPLY_MATCH_JOB, pending));
  }

  private async interrupted(rows: { userId: number; jobId: string }[]): Promise<void> {
    for (const { userId, jobId } of rows) {
      await this.prisma.jobResume.updateMany({
        where: { userId, jobId, aiStatus: JobMatchStatus.PENDING },
        data: { aiStatus: JobMatchStatus.FAILED, aiError: INTERRUPTED_MESSAGE },
      });
    }
  }

  async start(userId: number, jobId: string): Promise<void> {
    if (await rmRunActive(this.outbox, REPLY_MATCH_JOB, userId, jobId)) return;
    const [row, job] = await Promise.all([
      this.prisma.jobResume.findUnique({
        where: { userId_jobId: { userId, jobId } },
        select: { text: true },
      }),
      this.prisma.job.findUnique({
        where: { id: jobId },
        select: { title: true, description: true, company: { select: { name: true } } },
      }),
    ]);
    if (!row?.text.trim()) {
      throw apiError(
        BadRequestException,
        'JOB_RESUME_MISSING',
        'Save the Apply kit reply for this job first.',
      );
    }
    if (!job?.description?.trim()) {
      throw apiError(
        BadRequestException,
        'JOB_NO_DESCRIPTION',
        'This job has no description to compare your resume with.',
      );
    }
    // Checked now so the page can say the key is missing; the run reads it again.
    await this.queue.userAi(userId);
    const startedAt = new Date();
    // The request returns now; the runner checks and the page polls for the result.
    await queueRmRun(
      this.prisma,
      this.outbox,
      REPLY_MATCH_JOB,
      userId,
      { jobId, startedAt: startedAt.toISOString() },
      (tx) =>
        tx.jobResume.update({
          where: { userId_jobId: { userId, jobId } },
          data: {
            aiStatus: JobMatchStatus.PENDING,
            aiScore: null,
            aiError: null,
            aiMissing: [],
            aiTips: [],
            aiStartedAt: startedAt,
          },
          select: { userId: true },
        }),
    );
  }

  /**
   * The background job. Every final outcome, good or bad, ends up on the row; only a transient
   * failure is thrown, to be tried once more (see rmFailure). Safe to repeat: a second run scores
   * again, and only saves while the row is still this check.
   */
  private async run(bgJob: BackgroundJob): Promise<JobResult | undefined> {
    const userId = ownerOf(bgJob);
    const payload = rmPayload(bgJob);
    const { jobId } = payload;
    const startedAt = new Date(payload.startedAt ?? 0);
    // Set inside the queued run, so the finally below can delete the temporary copy.
    const temp: { rmResumeId: string | null } = { rmResumeId: null };
    try {
      const [ai, job] = await Promise.all([
        this.queue.userAi(userId),
        // Only a job on this user's own list (the worker checks again; the payload is ids only).
        this.prisma.job.findFirstOrThrow({
          where: { id: jobId, ...listedFor(userId) },
          select: { title: true, description: true, company: { select: { name: true } } },
        }),
      ]);
      const description = `${job.title} at ${job.company.name}\n\n${job.description ?? ''}`;
      const pdf = await this.documents.jobPdf(userId, jobId, 'resume');
      // Reading the resume and scoring it both use the AI: one turn with the user's key.
      const preview = await this.queue.run(ai, async () => {
        const uploaded = await this.client.uploadResume({
          name: 'apply-kit-resume.pdf',
          type: 'application/pdf',
          bytes: pdf.bytes,
        });
        temp.rmResumeId = uploaded.resume_id;
        if (uploaded.processing_status !== 'ready') throw new Error(NOT_READ_MESSAGE);
        const rmJobId = await this.client.uploadJob(description, uploaded.resume_id);
        return this.client.improvePreview(uploaded.resume_id, rmJobId);
      });
      const ats = preview.data.ats_score;
      if (!ats) throw new Error(NO_SCORE_MESSAGE);
      await this.save(userId, jobId, startedAt, {
        aiStatus: JobMatchStatus.READY,
        aiScore: ats.overall_score,
        aiError: null,
        aiMissing: ats.missing_keywords,
        aiTips: ats.recommendations,
      });
      return undefined;
    } catch (error) {
      this.logger.warn(`Reply match ${userId}:${jobId} failed: ${describeError(error)}`);
      return await rmFailure(bgJob, error, () =>
        this.save(userId, jobId, startedAt, {
          aiStatus: JobMatchStatus.FAILED,
          aiError: describeRunError(error),
        }).catch((e: unknown) => {
          this.logger.warn(`Could not save reply match ${userId}:${jobId}: ${describeError(e)}`);
        }),
      );
    } finally {
      if (temp.rmResumeId) {
        await this.client.deleteResume(temp.rmResumeId).catch((e: unknown) => {
          this.logger.warn(`Could not delete the temporary resume: ${describeError(e)}`);
        });
      }
    }
  }

  /** Only while the row is still the run that started: a newly saved resume clears it. */
  private async save(
    userId: number,
    jobId: string,
    startedAt: Date,
    data: {
      aiStatus: JobMatchStatus;
      aiScore?: number;
      aiError: string | null;
      aiMissing?: string[];
      aiTips?: string[];
    },
  ): Promise<void> {
    await this.prisma.jobResume.updateMany({
      where: { userId, jobId, aiStartedAt: startedAt },
      data,
    });
  }
}
