import { BadRequestException, Injectable } from '@nestjs/common';
import { apiError } from '../common/api-error';
import type { Prisma } from '../generated/prisma/client';
import { JobSource } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { listedFor } from './listed-for';
import type { JobCleanupInput } from './models/job-cleanup.model';
import { JobCleanupModel, JobDeleteImpact } from './models/job-cleanup.model';

/** The choices Settings offers. Null means Off (untouched jobs) or Never (skipped jobs). */
export const CLEANUP_DAYS = [3, 7, 14, 30];
export const SKIPPED_DAYS = [30, 60, 90];

/** A deleted job is remembered this long; after that a search may bring it back. */
export const REMEMBER_DAYS = 90;

/** Deleted jobs from before this are forgotten. */
export function forgetBefore(now = Date.now()): Date {
  return new Date(now - REMEMBER_DAYS * 24 * 60 * 60 * 1000);
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** At most this many jobs in one delete, so one click can't lock the database for long. */
export const MAX_DELETE = 500;

/**
 * Jobs you never acted on: no status (not even Saved), not in your Apply queue, no People contact
 * and not added by you. Only these are removed by the clean-up; the bin button can delete any job.
 * An automatic Fit score or Autopilot kit doesn't count: they are made for every new job.
 */
export function untouchedWhere(userId: number): Prisma.JobWhereInput {
  return {
    ...listedFor(userId),
    source: { not: JobSource.MANUAL },
    applications: { none: { userId } },
    applyQueue: { none: { userId } },
    contactLinks: { none: { userId } },
  };
}

/**
 * Untouched jobs that reached your list more than `days` days ago. Jobs you hid yourself count
 * (they never come back); jobs your rules skipped follow `skippedDueWhere` instead.
 */
export function untouchedDueWhere(userId: number, days: number, now: Date): Prisma.JobWhereInput {
  return {
    ...untouchedWhere(userId),
    listedFor: { some: { userId, addedAt: { lt: new Date(now.getTime() - days * DAY_MS) } } },
    hiddenBy: { none: { userId, reason: { not: null } } },
  };
}

/** Untouched jobs your rules skipped more than `days` days ago. */
export function skippedDueWhere(userId: number, days: number, now: Date): Prisma.JobWhereInput {
  return {
    ...untouchedWhere(userId),
    hiddenBy: {
      some: {
        userId,
        reason: { not: null },
        hiddenAt: { lt: new Date(now.getTime() - days * DAY_MS) },
      },
    },
  };
}

/**
 * Deleting jobs from one user's list. A job ad is saved once and shared, so "delete" means: take
 * it off your list, delete your own data for it, and remember its posting id so searches don't
 * bring it back. The shared ad itself goes only when nobody has it any more.
 */
@Injectable()
export class JobRemovalService {
  constructor(private readonly prisma: PrismaService) {}

  /** What a delete would also remove, for the confirm popup. Only counts your own data. */
  async impact(userId: number, jobIds: string[]): Promise<JobDeleteImpact> {
    const ids = (await this.listed(userId, jobIds)).map((job) => job.id);
    const where = { userId, jobId: { in: ids } };
    const [untouched, tracked, kits, contacts, messages] = await Promise.all([
      this.prisma.job.count({ where: { id: { in: ids }, ...untouchedWhere(userId) } }),
      this.prisma.application.count({ where }),
      this.prisma.jobResume.count({ where }),
      this.prisma.contactJob.count({ where }),
      this.prisma.outreachThread.count({ where }),
    ]);
    return { jobs: ids.length, untouched, tracked, kits, contacts, messages };
  }

  /**
   * Deletes these jobs for you. Jobs not on your list are left alone (and not counted), so an id
   * from someone else's list does nothing. Safe to run twice. Returns how many were deleted.
   */
  async remove(userId: number, jobIds: string[]): Promise<number> {
    const jobs = await this.listed(userId, jobIds);
    if (jobs.length === 0) return 0;
    const ids = jobs.map((job) => job.id);
    const where = { userId, jobId: { in: ids } };
    const externalIds = jobs.flatMap((job) => (job.externalId ? [job.externalId] : []));
    await this.prisma.$transaction([
      // Your People contacts stay; only their link to this job goes (and with it any message
      // drafts for this job, which the database removes with the link).
      this.prisma.contactJob.deleteMany({ where }),
      this.prisma.contactEvidence.updateMany({
        where: { jobId: { in: ids }, contact: { userId } },
        data: { jobId: null },
      }),
      this.prisma.peopleSearch.deleteMany({ where }),
      this.prisma.application.deleteMany({ where }),
      this.prisma.applicationEvent.deleteMany({ where }),
      this.prisma.applyQueueItem.deleteMany({ where }),
      this.prisma.jobResume.deleteMany({ where }),
      this.prisma.tailoredResume.deleteMany({ where }),
      this.prisma.jobMatch.deleteMany({ where }),
      this.prisma.jobFit.deleteMany({ where }),
      this.prisma.jobLanguages.deleteMany({ where }),
      this.prisma.jobTranslation.deleteMany({ where }),
      this.prisma.interviewPrep.deleteMany({ where }),
      this.prisma.removedTerm.deleteMany({ where }),
      this.prisma.mailSuggestion.deleteMany({ where }),
      this.prisma.hiddenJob.deleteMany({ where }),
      this.prisma.userJob.deleteMany({ where }),
      // Your deleted jobs from more than 90 days ago are forgotten (first, so deleting one of
      // them again starts its 90 days afresh).
      this.prisma.removedJob.deleteMany({ where: { userId, removedAt: { lte: forgetBefore() } } }),
      this.prisma.removedJob.createMany({
        data: externalIds.map((externalId) => ({ userId, externalId })),
        skipDuplicates: true,
      }),
    ]);
    await this.dropUnused(ids);
    return jobs.length;
  }

  /**
   * The shared ads nobody has any more. Another user's status or contact link keeps one too, so
   * deleting it can never take their data with it.
   */
  private async dropUnused(ids: string[]): Promise<void> {
    await this.prisma.job.deleteMany({
      where: {
        id: { in: ids },
        listedFor: { none: {} },
        applications: { none: {} },
        contactLinks: { none: {} },
      },
    });
  }

  /** Your clean-up settings and the last run, for Settings › Account. */
  async settings(userId: number): Promise<JobCleanupModel> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        jobCleanupDays: true,
        skippedCleanupDays: true,
        jobCleanupLastAt: true,
        jobCleanupLastCount: true,
        jobCleanupWarnedAt: true,
      },
    });
    const now = new Date();
    const [untouched, skipped] = await Promise.all([
      user.jobCleanupDays
        ? this.prisma.job.count({ where: untouchedDueWhere(userId, user.jobCleanupDays, now) })
        : 0,
      user.skippedCleanupDays
        ? this.prisma.job.count({ where: skippedDueWhere(userId, user.skippedCleanupDays, now) })
        : 0,
    ]);
    return {
      days: user.jobCleanupDays,
      skippedDays: user.skippedCleanupDays,
      lastRunAt: user.jobCleanupLastAt,
      lastRemoved: user.jobCleanupLastCount,
      dueTonight: untouched + skipped,
      waitsForWarning: user.jobCleanupWarnedAt === null,
    };
  }

  /** Ids of the jobs one rule says are due now, at most MAX_DELETE. */
  async dueIds(where: Prisma.JobWhereInput): Promise<string[]> {
    const jobs = await this.prisma.job.findMany({ where, select: { id: true }, take: MAX_DELETE });
    return jobs.map((job) => job.id);
  }

  async setSettings(userId: number, input: JobCleanupInput): Promise<JobCleanupModel> {
    const days = input.days ?? null;
    const skippedDays = input.skippedDays ?? null;
    if (days !== null && !CLEANUP_DAYS.includes(days)) {
      throw apiError(BadRequestException, 'CLEANUP_DAYS', 'Choose 3, 7, 14 or 30 days, or Off.');
    }
    if (skippedDays !== null && !SKIPPED_DAYS.includes(skippedDays)) {
      throw apiError(BadRequestException, 'CLEANUP_DAYS', 'Choose 30, 60 or 90 days, or never.');
    }
    await this.prisma.user.update({
      where: { id: userId },
      data: { jobCleanupDays: days, skippedCleanupDays: skippedDays },
    });
    return this.settings(userId);
  }

  /** The jobs from this list that are on your list. */
  private async listed(userId: number, jobIds: string[]) {
    if (jobIds.length > MAX_DELETE) {
      throw apiError(
        BadRequestException,
        'DELETE_TOO_MANY',
        `Delete at most ${MAX_DELETE} jobs at a time.`,
      );
    }
    return this.prisma.job.findMany({
      where: { id: { in: jobIds }, ...listedFor(userId) },
      select: { id: true, externalId: true },
    });
  }
}
