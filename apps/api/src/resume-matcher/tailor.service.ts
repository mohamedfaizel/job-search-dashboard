import type { OnApplicationBootstrap, OnModuleInit } from '@nestjs/common';
import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { apiError } from '../common/api-error';
import type { BackgroundJob, TailoredResume } from '../generated/prisma/client';
import { JobMatchStatus } from '../generated/prisma/enums';
import { kitFileName } from '../insights/pdf';
import { ownerOf } from '../outbox/job-owner';
import { JobRunnerService } from '../outbox/job-runner.service';
import { OutboxService } from '../outbox/outbox.service';
import type { JobResult } from '../outbox/outbox.types';
import { PrismaService } from '../prisma/prisma.service';
import {
  describeError,
  describeRunError,
  ResumeMatcherClient,
  ResumeMatcherHttpError,
} from './resume-matcher.client';
import type { TailoredResumeModel } from './resume-matcher.model';
import { RmAiQueue } from './rm-ai-queue';
import { orphanRows, queueRmRun, rmFailure, rmPayload, rmRunActive } from './rm-background';
import { loadRmJobInput, withRmJob } from './rm-job';

export const TAILOR_JOB = 'tailor';
const INTERRUPTED_MESSAGE = 'The API restarted while your resume was being tailored. Try again.';

/**
 * Has Resume-Matcher rewrite your master resume for one job, save it, and write a cover letter.
 * Like matching, it takes a minute or two, so `start` saves a PENDING row and a background job
 * together and returns at once; a runner does the work. The PDFs are printed by Resume-Matcher
 * on download.
 */
@Injectable()
export class TailorService implements OnModuleInit, OnApplicationBootstrap {
  private readonly logger = new Logger(TailorService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly client: ResumeMatcherClient,
    private readonly queue: RmAiQueue,
    private readonly outbox: OutboxService,
    private readonly runner: JobRunnerService,
  ) {}

  onModuleInit(): void {
    this.runner.register(TAILOR_JOB, {
      run: (job) => this.run(job),
      onDead: (job) => this.interrupted([{ userId: job.userId ?? 0, jobId: rmPayload(job).jobId }]),
    });
  }

  /** A PENDING row whose job is gone (from before this version, or lost) can't finish. */
  async onApplicationBootstrap(): Promise<void> {
    const pending = await this.prisma.tailoredResume.findMany({
      where: { status: JobMatchStatus.PENDING },
      select: { userId: true, jobId: true },
    });
    await this.interrupted(await orphanRows(this.outbox, TAILOR_JOB, pending));
  }

  private async interrupted(rows: { userId: number; jobId: string }[]): Promise<void> {
    for (const { userId, jobId } of rows) {
      await this.prisma.tailoredResume.updateMany({
        where: { userId, jobId, status: JobMatchStatus.PENDING },
        data: { status: JobMatchStatus.FAILED, error: INTERRUPTED_MESSAGE, finishedAt: new Date() },
      });
    }
  }

  async get(userId: number, jobId: string): Promise<TailoredResumeModel | null> {
    const [row, resume] = await Promise.all([
      this.prisma.tailoredResume.findUnique({ where: { userId_jobId: { userId, jobId } } }),
      this.prisma.matcherResume.findUnique({ where: { userId }, select: { syncedAt: true } }),
    ]);
    return row ? toModel(row, resume?.syncedAt ?? null) : null;
  }

  async start(userId: number, jobId: string): Promise<TailoredResumeModel> {
    // A second click while it runs just shows the one that is already going.
    if (await rmRunActive(this.outbox, TAILOR_JOB, userId, jobId)) {
      const current = await this.get(userId, jobId);
      if (current) return current;
    }

    // Checked now so the page can say what is missing (the key first); the run reads them again.
    await this.queue.userAi(userId);
    const [input, previous, match] = await Promise.all([
      loadRmJobInput(this.prisma, userId, jobId),
      this.prisma.tailoredResume.findUnique({ where: { userId_jobId: { userId, jobId } } }),
      this.prisma.jobMatch.findUnique({
        where: { userId_jobId: { userId, jobId } },
        select: { rmJobId: true },
      }),
    ]);

    const data = {
      status: JobMatchStatus.PENDING,
      error: null,
      rmResumeId: null,
      score: null,
      coverLetter: null,
      resumeFileName: input.resumeFileName,
      startedAt: new Date(),
      finishedAt: null,
    };
    // The request returns now; the runner tailors and the page polls for the result. Not queued
    // when a run started meanwhile: then the row shows that run.
    const payload = {
      jobId,
      // A match already sent this job to Resume-Matcher; reuse its copy.
      rmJobId: previous?.rmJobId ?? match?.rmJobId ?? null,
      oldRmResumeId: previous?.rmResumeId ?? null,
    };
    await queueRmRun(this.prisma, this.outbox, TAILOR_JOB, userId, payload, (tx) =>
      tx.tailoredResume.upsert({
        where: { userId_jobId: { userId, jobId } },
        create: { userId, jobId, ...data },
        update: data,
      }),
    );
    const row = await this.prisma.tailoredResume.findUniqueOrThrow({
      where: { userId_jobId: { userId, jobId } },
    });
    return toModel(row, input.resumeSyncedAt);
  }

  /** The tailored resume or its cover letter as a PDF, for a download link. */
  /** "CV_Acme_Developer.pdf" or "CL_Acme.pdf", like every other kit file. */
  async pdfName(jobId: string, kind: 'resume' | 'cover-letter'): Promise<string> {
    const job = await this.prisma.job.findUnique({
      where: { id: jobId },
      select: { title: true, company: { select: { name: true } } },
    });
    return kitFileName(kind === 'resume' ? 'CV' : 'CL', job?.company.name ?? '', job?.title ?? '');
  }

  async pdf(userId: number, jobId: string, kind: 'resume' | 'cover-letter'): Promise<Uint8Array> {
    const row = await this.prisma.tailoredResume.findUnique({
      where: { userId_jobId: { userId, jobId } },
    });
    if (row?.status !== JobMatchStatus.READY || !row.rmResumeId) {
      throw apiError(NotFoundException, 'TAILOR_FIRST', 'Tailor your resume for this job first.');
    }
    if (kind === 'cover-letter' && !row.coverLetter) {
      throw apiError(
        NotFoundException,
        'NO_COVER_LETTER',
        'There is no cover letter for this job. Tailor again.',
      );
    }
    return kind === 'resume'
      ? this.client.resumePdf(row.rmResumeId)
      : this.client.coverLetterPdf(row.rmResumeId);
  }

  /**
   * The background job. Every final outcome, good or bad, ends up on the row; only a transient
   * failure is thrown, to be tried once more (see rmFailure). Safe to repeat: a second run
   * tailors again and replaces the first copy.
   */
  private async run(job: BackgroundJob): Promise<JobResult | undefined> {
    const userId = ownerOf(job);
    const { jobId, rmJobId, oldRmResumeId } = rmPayload(job);
    const ref = { rmJobId: rmJobId ?? null };
    try {
      const [ai, input] = await Promise.all([
        this.queue.userAi(userId),
        loadRmJobInput(this.prisma, userId, jobId),
      ]);
      // Both AI steps in one turn, so the cover letter is written with the same key.
      const { tailored, coverLetter } = await this.queue.run(ai, async () => {
        const tailored = await withRmJob(this.client, input, ref, (id) =>
          this.client.improve(input.rmResumeId, id),
        );
        // The resume is what matters; a failed cover letter only leaves that part empty.
        const coverLetter =
          tailored.data.cover_letter ??
          (await this.client.generateCoverLetter(tailored.data.resume_id).catch((e: unknown) => {
            this.logger.warn(`Cover letter ${userId}:${jobId} failed: ${describeError(e)}`);
            return null;
          }));
        return { tailored, coverLetter };
      });
      const rmResumeId = tailored.data.resume_id;
      await this.save(userId, jobId, {
        status: JobMatchStatus.READY,
        rmJobId: ref.rmJobId,
        rmResumeId,
        score: tailored.data.ats_score?.overall_score ?? null,
        coverLetter,
      });
      if (oldRmResumeId) await this.deleteOld(oldRmResumeId);
      return undefined;
    } catch (error) {
      this.logger.warn(`Tailoring ${userId}:${jobId} failed: ${describeError(error)}`);
      return rmFailure(job, error, () =>
        this.save(userId, jobId, {
          status: JobMatchStatus.FAILED,
          rmJobId: ref.rmJobId,
          error: describeRunError(error),
        }).catch((e: unknown) => {
          // The job or user was deleted meanwhile; there is nothing left to update.
          this.logger.warn(`Could not save tailoring ${userId}:${jobId}: ${describeError(e)}`);
        }),
      );
    }
  }

  /** The previous tailored copy is replaced; leaving it would only clutter Resume-Matcher. */
  private async deleteOld(rmResumeId: string): Promise<void> {
    await this.client.deleteResume(rmResumeId).catch((e: unknown) => {
      if (!(e instanceof ResumeMatcherHttpError && e.rmStatus === 404)) {
        this.logger.warn(`Could not delete old tailored resume ${rmResumeId}: ${describeError(e)}`);
      }
    });
  }

  private async save(
    userId: number,
    jobId: string,
    data: Partial<Omit<TailoredResume, 'userId' | 'jobId'>>,
  ): Promise<void> {
    await this.prisma.tailoredResume.update({
      where: { userId_jobId: { userId, jobId } },
      data: { ...data, finishedAt: new Date() },
    });
  }
}

function toModel(row: TailoredResume, resumeSyncedAt: Date | null): TailoredResumeModel {
  return {
    jobId: row.jobId,
    status: row.status,
    error: row.error,
    score: row.score,
    coverLetter: row.coverLetter,
    resumeFileName: row.resumeFileName,
    startedAt: row.startedAt,
    finishedAt: row.finishedAt,
    outdated: resumeSyncedAt !== null && resumeSyncedAt > row.startedAt,
  };
}
