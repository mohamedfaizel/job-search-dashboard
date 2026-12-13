import type { OnModuleInit } from '@nestjs/common';
import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { completeWithBackup } from '../api-keys/ai-backup';
import { ApiKeysService } from '../api-keys/api-keys.service';
import { apiError } from '../common/api-error';
import { getErrorMessage } from '../common/errors';
import type { BackgroundJob } from '../generated/prisma/client';
import { ApplicationStatus } from '../generated/prisma/enums';
import { NotificationsService } from '../notifications/notifications.service';
import { ownerOf } from '../outbox/job-owner';
import { JobRunnerService } from '../outbox/job-runner.service';
import type { JobResult } from '../outbox/outbox.types';
import { PrismaService } from '../prisma/prisma.service';
import { SalaryService } from '../salary/salary.service';
import { OFFER_NOTES, OFFER_NOTES_JOB } from './offer-job';
import type { OfferNoteModel } from './offer-notes.model';
import { cleanNotes, fixedOfferNotes, placeOffer } from './offer-text';

/** A yearly amount nobody types by mistake as an offer. */
const MAX_AMOUNT = 10_000_000;

/**
 * Offer helper: when a job moves to Offer, the app writes salary and negotiation notes for it in
 * the background: with your own AI key (the Salary tab's negotiation prompt), or the free fixed
 * tips without one. You type the amount they offered and see where it sits in the market.
 */
@Injectable()
export class OfferNotesService implements OnModuleInit {
  private readonly logger = new Logger(OfferNotesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly runner: JobRunnerService,
    private readonly salary: SalaryService,
    private readonly keys: ApiKeysService,
    private readonly bell: NotificationsService,
  ) {}

  onModuleInit(): void {
    this.runner.register(OFFER_NOTES_JOB, { run: (job) => this.run(job) });
  }

  /**
   * Writes the notes once. Run twice (a retry, or a second Offer), it finds them written and
   * does nothing; the bell note has one key per job.
   */
  async run(job: BackgroundJob): Promise<JobResult | undefined> {
    const payload = job.payload as { jobId?: unknown };
    if (typeof payload.jobId !== 'string') return undefined;
    const userId = ownerOf(job);
    await this.write(userId, payload.jobId, false);
    return undefined;
  }

  /** The notes for one of your jobs, with where your offer sits. Null when none are written. */
  async note(userId: number, jobId: string): Promise<OfferNoteModel | null> {
    const row = await this.prisma.offerNote.findUnique({
      where: { userId_jobId: { userId, jobId } },
    });
    if (!row) return null;
    const range = row.offerAmount === null ? null : await this.salary.research(userId, jobId);
    return {
      jobId: row.jobId,
      notes: row.notes,
      aiWritten: row.aiWritten,
      offerAmount: row.offerAmount,
      place: range ? placeOffer(row.offerAmount, range) : null,
      writtenAt: row.writtenAt,
    };
  }

  /** "Their offer": the yearly amount, or null to clear it. */
  async setAmount(userId: number, jobId: string, amount: number | null): Promise<OfferNoteModel> {
    if (amount !== null && (!Number.isInteger(amount) || amount <= 0 || amount > MAX_AMOUNT)) {
      throw apiError(BadRequestException, 'OFFER_AMOUNT_INVALID', 'Type a yearly amount.');
    }
    const { count } = await this.prisma.offerNote.updateMany({
      where: { userId, jobId },
      data: { offerAmount: amount },
    });
    if (count === 0) {
      throw apiError(NotFoundException, 'OFFER_NOTE_NOT_FOUND', 'No offer notes for this job.');
    }
    return (await this.note(userId, jobId)) as OfferNoteModel;
  }

  /** "Write again": new notes now (for example after you saved an AI key). */
  async rewrite(userId: number, jobId: string): Promise<OfferNoteModel> {
    await this.write(userId, jobId, true);
    return (await this.note(userId, jobId)) as OfferNoteModel;
  }

  private async write(userId: number, jobId: string, again: boolean): Promise<void> {
    const existing = await this.prisma.offerNote.findUnique({
      where: { userId_jobId: { userId, jobId } },
      select: { offerAmount: true },
    });
    if (existing && !again) return;
    const app = await this.prisma.application.findUnique({
      where: { userId_jobId: { userId, jobId } },
      select: {
        status: true,
        job: { select: { title: true, company: { select: { name: true } } } },
      },
    });
    // The job left Offer before the notes were written: nothing to do.
    if (app?.status !== ApplicationStatus.OFFER) {
      if (again) {
        throw apiError(BadRequestException, 'NOT_AN_OFFER', 'This job is not at Offer.');
      }
      return;
    }
    const research = await this.salary.research(userId, jobId);
    const { notes, aiWritten } = await this.notesFor(userId, research);
    await this.prisma.offerNote.upsert({
      where: { userId_jobId: { userId, jobId } },
      create: { userId, jobId, notes, aiWritten },
      update: { notes, aiWritten, writtenAt: new Date() },
    });
    if (again) return;
    await this.bell.push(
      userId,
      OFFER_NOTES,
      {
        searchName: '',
        count: 1,
        fitMin: 0,
        jobs: [{ id: jobId, title: app.job.title, company: app.job.company.name, fit: 0 }],
      },
      `${OFFER_NOTES}:${userId}:${jobId}`,
    );
  }

  /** Your AI writes them from the negotiation prompt; the free tips when it can't. */
  private async notesFor(
    userId: number,
    research: Awaited<ReturnType<SalaryService['research']>>,
  ): Promise<{ notes: string; aiWritten: boolean }> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { locale: true },
    });
    const fixed = { notes: fixedOfferNotes(research, user.locale === 'de'), aiWritten: false };
    const ai = await this.keys.aiChoices(userId);
    if (!ai) return fixed;
    try {
      const answer = await completeWithBackup(ai, research.prompt, { maxTokens: 2500 });
      const notes = cleanNotes(answer.text);
      return notes ? { notes, aiWritten: true } : fixed;
    } catch (error) {
      this.logger.warn(`Offer notes AI failed for user ${userId}: ${getErrorMessage(error)}`);
      return fixed;
    }
  }
}
