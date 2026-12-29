import type { OnApplicationBootstrap } from '@nestjs/common';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { apiError } from '../common/api-error';
import type { Prisma } from '../generated/prisma/client';
import { ApplicationStatus, JobSource } from '../generated/prisma/enums';
import { FitService } from '../insights/fit.service';
import { detectLanguage } from '../insights/text';
import type { MappedJob } from '../jobhunter/jobhunter.mapper';
import { offerNotesJob } from '../offer-notes/offer-job';
import { OutboxService } from '../outbox/outbox.service';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateJobInput } from './dto/create-job.input';
import type { JobFilterInput, JobsArgs, JobSortInput } from './dto/jobs.args';
import { isFollowUpDue } from './follow-up';
import { funnelStats } from './funnel';
import type { Funnel } from './funnel';
import { forgetBefore } from './job-removal.service';
import { listedFor } from './listed-for';
import { JobSortField, SortDirection } from './models/enums';
import type { JobFilterOptions, JobPage } from './models/job.model';
import { checkTrust, REPOST_LOOKBACK_DAYS } from './trust';
import type { TrustResult } from './trust';
import { boardOf, mayBeTwins, sameCity, sameUrl, tooOld, twinKey, twinsInBatch } from './twins';
import { visaSponsorship } from './visa';

/** Loads the company and this user's application, match and fit, so those fields are theirs. */
function forUser(userId: number) {
  return {
    company: true,
    applications: { where: { userId }, select: { status: true } },
    matches: { where: { userId }, select: { status: true, score: true } },
    fits: { where: { userId }, select: { score: true, estimate: true } },
    jobResumes: { where: { userId }, select: { score: true } },
    hiddenBy: { where: { userId }, select: { reason: true } },
  } satisfies Prisma.JobInclude;
}
type JobForUser = Prisma.JobGetPayload<{ include: ReturnType<typeof forUser> }>;

/**
 * Which hidden jobs a page shows. A rule-skipped job is a hidden job with a reason: it shows only
 * in the Skipped view, the ones you hid yourself only in Hidden, and neither in the normal list.
 */
function hiddenWhere(userId: number, filter: JobFilterInput | undefined): Prisma.JobWhereInput {
  if (filter?.skipped) return { hiddenBy: { some: { userId, reason: { not: null } } } };
  if (filter?.hidden) return { hiddenBy: { some: { userId, reason: null } } };
  return { NOT: { hiddenBy: { some: { userId } } } };
}

/** The job as one user sees it: no application row means they haven't acted on it. */
function withStatus({ applications, matches, fits, jobResumes, hiddenBy, ...job }: JobForUser) {
  const match = matches[0];
  return {
    ...job,
    applicationStatus: applications[0]?.status ?? ApplicationStatus.NONE,
    matchStatus: match?.status ?? null,
    matchScore: match?.score ?? null,
    fitScore: fits[0]?.score ?? null,
    fitEstimate: fits[0]?.estimate ?? false,
    applyScore: jobResumes[0]?.score ?? null,
    skipReason: hiddenBy[0]?.reason ?? null,
  };
}

/** Opening Job posts again within this long counts as the same visit, so the New badges stay. */
const VISIT_GAP_MS = 30 * 60 * 1000;

export interface UpsertResult {
  created: number;
  updated: number;
  /** New postings that were a job we already had from another board, so not saved twice. */
  merged?: number;
  /** Postings older than the search's "Posted" days, so not saved. */
  tooOld?: number;
  /** Postings in a language the search did not ask for, so not saved. */
  otherLanguage?: number;
}

export interface UpsertOptions {
  /** The search's "Posted" days: older postings are left out. */
  maxAgeDays?: number | undefined;
  /** When the search started, for the age check. */
  now?: Date;
  /** The search's languages (ISO 639-1). Empty or missing = every language. */
  languages?: string[] | undefined;
}

/**
 * True when a posting is in a language the search did not ask for. A posting whose language
 * we could not tell (too short) is kept, so a good job is never lost.
 */
export function otherLanguage(language: string | null | undefined, wanted?: string[]): boolean {
  if (!wanted?.length || !language) return false;
  return !wanted.some((code) => code.toLowerCase() === language.toLowerCase());
}

// Kept here too, because other features import it from the jobs service.
export { sameJobTitle } from './twins';

@Injectable()
export class JobsService implements OnApplicationBootstrap {
  private readonly logger = new Logger(JobsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly fit: FitService,
    private readonly outbox: OutboxService,
  ) {}

  /** Jobs saved before the visa tag existed get it on the next start. */
  async onApplicationBootstrap(): Promise<void> {
    const checked = await this.backfillVisa();
    if (checked > 0) this.logger.log(`Read the visa sponsorship of ${checked} saved jobs`);
  }

  /** Reads the visa tag of every job that has none yet, 200 at a time. Returns how many. */
  async backfillVisa(): Promise<number> {
    let total = 0;
    for (;;) {
      const jobs = await this.prisma.job.findMany({
        where: { visa: null },
        select: { id: true, description: true, raw: true },
        take: 200,
      });
      if (jobs.length === 0) return total;
      await this.prisma.$transaction(
        jobs.map((job) => {
          const raw = job.raw as { visa_sponsorship?: string | null } | null;
          return this.prisma.job.update({
            where: { id: job.id },
            data: { visa: visaSponsorship(job.description, raw?.visa_sponsorship) },
          });
        }),
      );
      total += jobs.length;
    }
  }

  /**
   * Called when you open Job posts. Returns the time after which jobs count as New on this visit:
   * the end of your previous visit, or null on your very first one (then nothing is New).
   * Opening it again within 30 minutes is the same visit, so the badges don't vanish on a reload.
   */
  async startJobsVisit(userId: number, now = new Date()): Promise<Date | null> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { jobsLastSeenAt: true, jobsNewSince: true },
    });
    const last = user.jobsLastSeenAt;
    const sameVisit = last !== null && now.getTime() - last.getTime() < VISIT_GAP_MS;
    const newSince = sameVisit ? user.jobsNewSince : last;
    await this.prisma.user.update({
      where: { id: userId },
      data: { jobsLastSeenAt: now, jobsNewSince: newSince },
    });
    return newSince;
  }

  /**
   * One page of the jobs on `userId`'s list (the ones they imported or added): their hidden jobs
   * are left out, or only those.
   */
  async findPage(userId: number, { filter, sort, page, pageSize }: JobsArgs): Promise<JobPage> {
    const where: Prisma.JobWhereInput = {
      AND: [listedFor(userId), buildWhere(filter, userId), hiddenWhere(userId, filter)],
    };
    // Fit scores are worked out again here when your resume, removed terms or the jobs changed.
    await this.fit.ensureFresh(userId);
    if (sort?.field === JobSortField.FIT) {
      return this.findPageByFit(userId, where, sort.direction, page, pageSize);
    }
    const [items, total] = await this.prisma.$transaction([
      this.prisma.job.findMany({
        where,
        orderBy: buildOrderBy(sort),
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: forUser(userId),
      }),
      this.prisma.job.count({ where }),
    ]);
    return { items: items.map(withStatus), total, page, pageSize };
  }

  /**
   * Fit is per user (the JobFit table), and Prisma can't order jobs by a filtered relation. So
   * the matching jobs' ids and scores are sorted here, then only one page of jobs is loaded.
   */
  private async findPageByFit(
    userId: number,
    where: Prisma.JobWhereInput,
    direction: SortDirection,
    page: number,
    pageSize: number,
  ): Promise<JobPage> {
    const all = await this.prisma.job.findMany({
      where,
      select: { id: true, postedAt: true, fits: { where: { userId }, select: { score: true } } },
    });
    const sign = direction === SortDirection.ASC ? 1 : -1;
    const ranked = all
      .map((job) => ({ id: job.id, postedAt: job.postedAt, score: job.fits[0]?.score ?? null }))
      // No score goes last either way; ties show the newest first, then by id so pages are stable.
      .sort(
        (a, b) =>
          (a.score === null ? 1 : 0) - (b.score === null ? 1 : 0) ||
          sign * ((a.score ?? 0) - (b.score ?? 0)) ||
          b.postedAt.getTime() - a.postedAt.getTime() ||
          a.id.localeCompare(b.id),
      );
    const ids = ranked.slice((page - 1) * pageSize, page * pageSize).map((job) => job.id);
    const rows = await this.prisma.job.findMany({
      where: { id: { in: ids } },
      include: forUser(userId),
    });
    const byId = new Map(rows.map((row) => [row.id, row]));
    const items = ids.flatMap((id) => {
      const row = byId.get(id);
      return row ? [withStatus(row)] : [];
    });
    return { items, total: all.length, page, pageSize };
  }

  /** One job on this user's list. Someone else's job is "not found", like a wrong id. */
  async findOne(userId: number, id: string) {
    const job = await this.prisma.job.findFirst({
      where: { id, ...listedFor(userId) },
      include: forUser(userId),
    });
    if (!job) throw apiError(NotFoundException, 'JOB_NOT_FOUND', `Job ${id} not found`, { id });
    return withStatus(job);
  }

  /** "Is this job real?": reposts of the same ad, its age, and scam signs in the text. */
  /** Only for a job on your own list: someone else's job is "not found", like a wrong id. */
  async trust(userId: number, id: string, now = new Date()): Promise<TrustResult> {
    const job = await this.prisma.job.findFirst({
      where: { id, ...listedFor(userId) },
      select: {
        companyId: true,
        title: true,
        description: true,
        postedAt: true,
        postingStatus: true,
      },
    });
    if (!job) throw apiError(NotFoundException, 'JOB_NOT_FOUND', `Job ${id} not found`, { id });
    const earlier = await this.prisma.job.findMany({
      where: {
        companyId: job.companyId,
        id: { not: id },
        postedAt: {
          lt: job.postedAt,
          gte: new Date(job.postedAt.getTime() - REPOST_LOOKBACK_DAYS * 24 * 60 * 60 * 1000),
        },
      },
      select: { title: true, postedAt: true },
    });
    return checkTrust(job, earlier, now);
  }

  /** The jobs this user is tracking (any status but NONE), most recently moved first. */
  async applications(userId: number, now = new Date()) {
    const rows = await this.prisma.application.findMany({
      where: { userId },
      orderBy: [{ statusChangedAt: 'desc' }, { jobId: 'asc' }],
      include: { job: { include: forUser(userId) } },
    });
    return rows.map((row) => ({
      status: row.status,
      updatedAt: row.statusChangedAt,
      followedUpAt: row.followedUpAt,
      followUpDue: isFollowUpDue(row, now),
      job: withStatus(row.job),
    }));
  }

  /** Your funnel: how far the jobs on your tracker got, from their status history. */
  async funnel(userId: number, now = new Date()): Promise<Funnel> {
    const rows = await this.prisma.application.findMany({
      where: { userId },
      select: { jobId: true, status: true, job: { select: { source: true } } },
    });
    const events = await this.prisma.applicationEvent.findMany({
      where: { userId },
      select: { jobId: true, status: true, at: true },
    });
    return funnelStats(
      rows.map((row) => ({
        status: row.status,
        source: row.job.source,
        events: events.filter((event) => event.jobId === row.jobId),
      })),
      now,
    );
  }

  /**
   * You followed up on an application (sent an email, called): the "Follow up?" reminder goes
   * away and comes back after another FOLLOW_UP_DAYS without news. Returns your tracker.
   */
  async markFollowedUp(userId: number, jobId: string, now = new Date()) {
    const { count } = await this.prisma.application.updateMany({
      where: { userId, jobId },
      data: { followedUpAt: now },
    });
    if (count === 0) {
      throw apiError(NotFoundException, 'JOB_NOT_FOUND', `Job ${jobId} is not on your tracker`, {
        id: jobId,
      });
    }
    return this.applications(userId, now);
  }

  /** The filter choices, taken from the jobs on this user's list only. */
  async filterOptions(userId: number): Promise<JobFilterOptions> {
    const distinct = async (
      field:
        'seniority' | 'jobFunction' | 'city' | 'countryCode' | 'language' | 'provider' | 'industry',
    ) => {
      const rows = await this.prisma.job.findMany({
        where: { [field]: { not: null }, ...listedFor(userId) },
        distinct: [field],
        select: { [field]: true },
        orderBy: { [field]: 'asc' },
      });
      return (
        rows
          // The computed `select` key hides the row type from TypeScript, so name it here.
          .map((row) => (row as unknown as Record<string, string | null>)[field])
          .filter((v): v is string => !!v)
      );
    };

    const [
      companies,
      skills,
      seniorities,
      jobFunctions,
      cities,
      countryCodes,
      languages,
      providers,
      industries,
      alsoOn,
    ] = await Promise.all([
      this.prisma.company.findMany({
        where: { jobs: { some: listedFor(userId) } },
        select: { name: true },
        orderBy: { name: 'asc' },
      }),
      this.prisma.$queryRaw<{ skill: string }[]>`
          SELECT DISTINCT unnest(j.skills) AS skill FROM "Job" j
          JOIN "UserJob" u ON u."jobId" = j.id AND u."userId" = ${userId}
          ORDER BY skill`,
      distinct('seniority'),
      distinct('jobFunction'),
      distinct('city'),
      distinct('countryCode'),
      distinct('language'),
      distinct('provider'),
      distinct('industry'),
      this.prisma.$queryRaw<{ board: string }[]>`
          SELECT DISTINCT unnest(j."alsoOn") AS board FROM "Job" j
          JOIN "UserJob" u ON u."jobId" = j.id AND u."userId" = ${userId}`,
    ]);

    return {
      companies: companies.map((c) => c.name),
      skills: skills.map((s) => s.skill),
      seniorities,
      jobFunctions,
      cities,
      countryCodes,
      languages,
      providers: [...new Set([...providers, ...alsoOn.map((row) => row.board)])].sort((a, b) =>
        a.localeCompare(b),
      ),
      industries,
    };
  }

  /** Adds a job by hand. A status in the input becomes the creator's own application. */
  /**
   * Stops a job being added by hand twice: the same link, or the same title at the same company,
   * already on your list. You can still add it with `allowDuplicate`.
   */
  private async refuseDuplicate(userId: number, title: string, company: string, url?: string) {
    const match = await this.prisma.job.findFirst({
      where: {
        ...listedFor(userId),
        OR: [
          ...(url?.trim() ? [{ url: url.trim() }] : []),
          {
            title: { equals: title.trim(), mode: 'insensitive' as const },
            company: { name: { equals: company.trim(), mode: 'insensitive' as const } },
          },
        ],
      },
      select: {
        id: true,
        title: true,
        company: { select: { name: true } },
        listedFor: { where: { userId }, select: { addedAt: true } },
      },
    });
    if (!match) return;
    throw apiError(
      ConflictException,
      'JOB_ALREADY_LISTED',
      `This job is already on your list: ${match.title} at ${match.company.name}.`,
      {
        id: match.id,
        title: match.title,
        company: match.company.name,
        addedAt: (match.listedFor[0]?.addedAt ?? new Date()).toISOString(),
      },
    );
  }

  async create(userId: number, input: CreateJobInput) {
    const { companyName, salaryMinUsd, salaryMaxUsd, applicationStatus, allowDuplicate, ...rest } =
      input;
    if (salaryMinUsd !== undefined && salaryMaxUsd !== undefined && salaryMinUsd > salaryMaxUsd) {
      throw apiError(
        BadRequestException,
        'SALARY_ORDER',
        'salaryMinUsd cannot be greater than salaryMaxUsd',
      );
    }

    if (!allowDuplicate) await this.refuseDuplicate(userId, rest.title, companyName, rest.url);

    const job = await this.prisma.job.create({
      data: {
        ...rest,
        countryCode: rest.countryCode?.toUpperCase() ?? null,
        // Hand-added jobs rarely say their language, so guess it from the description.
        language: rest.language?.toLowerCase() ?? detectLanguage(rest.description),
        visa: visaSponsorship(rest.description ?? null),
        salaryMinUsd: salaryMinUsd ?? null,
        salaryMaxUsd: salaryMaxUsd ?? null,
        source: JobSource.MANUAL,
        postedAt: rest.postedAt ?? new Date(),
        listedFor: { create: { userId } },
        company: {
          connectOrCreate: {
            where: { name: companyName.trim() },
            create: { name: companyName.trim() },
          },
        },
        ...(applicationStatus && applicationStatus !== ApplicationStatus.NONE
          ? { applications: { create: { userId, status: applicationStatus } } }
          : {}),
      },
      include: forUser(userId),
    });
    return withStatus(job);
  }

  /**
   * Undo of "Save by itself": takes a hand-added job off your list. When no one else has it on
   * theirs, the job itself goes too (with your status and notes for it).
   */
  async undoAdd(userId: number, jobId: string): Promise<boolean> {
    const job = await this.findOne(userId, jobId);
    if (job.source !== JobSource.MANUAL) {
      throw apiError(
        BadRequestException,
        'NOT_ADDED_BY_HAND',
        'Only jobs you added can be undone.',
      );
    }
    await this.prisma.userJob.deleteMany({ where: { userId, jobId } });
    const others = await this.prisma.userJob.count({ where: { jobId } });
    if (others === 0) await this.prisma.job.delete({ where: { id: jobId } });
    return true;
  }

  /** Hides a job from one user's table. Hiding it again does nothing. */
  async hide(userId: number, jobId: string): Promise<boolean> {
    await this.findOne(userId, jobId);
    await this.prisma.hiddenJob.upsert({
      where: { userId_jobId: { userId, jobId } },
      create: { userId, jobId },
      update: {},
    });
    // A hidden job no longer waits in your Apply queue.
    await this.prisma.applyQueueItem.deleteMany({ where: { userId, jobId } });
    return true;
  }

  async unhide(userId: number, jobId: string): Promise<boolean> {
    await this.prisma.hiddenJob.deleteMany({ where: { userId, jobId } });
    return true;
  }

  hiddenCount(userId: number): Promise<number> {
    // Jobs your rules skipped have their own Skipped count (alertJobs.skipped).
    return this.prisma.hiddenJob.count({ where: { userId, reason: null } });
  }

  /** Moves one user's application for a job. NONE removes it from their tracker. */
  async updateApplicationStatus(userId: number, jobId: string, status: ApplicationStatus) {
    await this.findOne(userId, jobId); // gives a clean "not found" error instead of a Prisma one
    if (status === ApplicationStatus.NONE) {
      await this.prisma.$transaction([
        this.prisma.application.deleteMany({ where: { userId, jobId } }),
        // Tracked again later, it starts a fresh history.
        this.prisma.applicationEvent.deleteMany({ where: { userId, jobId } }),
      ]);
    } else {
      const current = await this.prisma.application.findUnique({
        where: { userId_jobId: { userId, jobId } },
        select: { status: true },
      });
      // Choosing the same status again doesn't restart the follow-up clock.
      if (current?.status !== status) {
        await this.prisma.$transaction(async (tx) => {
          await tx.application.upsert({
            where: { userId_jobId: { userId, jobId } },
            create: { userId, jobId, status },
            update: { status, statusChangedAt: new Date() },
          });
          await tx.applicationEvent.create({ data: { userId, jobId, status } });
          // Offer helper: the notes are written in the background, saved with the move.
          if (status === ApplicationStatus.OFFER) {
            await this.outbox.enqueue(offerNotesJob(userId, jobId), tx);
          }
        });
        if (status === ApplicationStatus.OFFER) this.outbox.nudge();
      }
    }
    // Applied (or further along): it no longer waits in your Apply queue.
    if (status !== ApplicationStatus.NONE && status !== ApplicationStatus.SAVED) {
      await this.prisma.applyQueueItem.deleteMany({ where: { userId, jobId } });
    }
    return this.findOne(userId, jobId);
  }

  /**
   * Saves imported postings and puts them on `userId`'s list. Re-running with the same postings
   * updates them in place (matched on externalId). Application statuses live in their own table,
   * so they stay. "created" counts the jobs new to this user's list, even when another user
   * imported them first. A job keeps the posted date it was first saved with, so a re-import
   * can't make an old job look new.
   */
  async upsertMany(
    postings: MappedJob[],
    userId?: number,
    options: UpsertOptions = {},
  ): Promise<UpsertResult> {
    const { maxAgeDays } = options;
    const now = options.now ?? new Date();
    // Jobs this user deleted are not saved or counted again for them.
    const removed = new Set(userId === undefined ? [] : await this.removedIds(userId));
    const notRemoved = postings.filter((m) => !removed.has(m.job.externalId));
    // Only boards without their own language filter send other languages; they stop here.
    const inLanguage = notRemoved.filter((m) => !otherLanguage(m.job.language, options.languages));
    const wrong = notRemoved.length - inLanguage.length;
    const fresh =
      maxAgeDays === undefined
        ? inLanguage
        : inLanguage.filter((m) => !tooOld(m.job, maxAgeDays, now));
    const old = inLanguage.length - fresh.length;
    // What was left out, for the counts each board shows.
    const left = { ...(old ? { tooOld: old } : {}), ...(wrong ? { otherLanguage: wrong } : {}) };
    // The same job twice in this batch is saved once.
    const batch = twinsInBatch(fresh);
    const mapped = batch.kept;
    if (mapped.length === 0) return { created: 0, updated: 0, merged: batch.dropped, ...left };

    const existing = await this.prisma.job.findMany({
      where: { externalId: { in: mapped.map((m) => m.job.externalId) } },
      select: {
        externalId: true,
        postingStatus: true,
        listedFor: { where: { userId: userId ?? -1 }, select: { userId: true } },
      },
    });
    // Already on this user's list (or, with no user, already saved at all).
    const existingIds = new Set(
      existing
        .filter((e) => userId === undefined || e.listedFor.length > 0)
        .map((e) => e.externalId),
    );
    // Our still-open check found these closed; a re-import must not reopen them.
    const expiredIds = new Set(
      existing.filter((e) => e.postingStatus === 'expired').map((e) => e.externalId),
    );

    // One company row per name; keep any domain/logo we already have.
    const companyIds = new Map<string, number>();
    for (const { company } of mapped) {
      if (companyIds.has(company.name)) continue;
      const row = await this.prisma.company.upsert({
        where: { name: company.name },
        create: company,
        update: {
          ...(company.domain ? { domain: company.domain } : {}),
          ...(company.logoUrl ? { logoUrl: company.logoUrl } : {}),
        },
        select: { id: true },
      });
      companyIds.set(company.name, row.id);
    }

    // A posting we don't have yet may be a job we already saved: same link, or same company,
    // title and city. Then the job we have gets this board's name in `alsoOn` instead of a twin.
    const known = new Set(existing.map((e) => e.externalId));
    const twins = await this.findTwins(mapped.filter((m) => !known.has(m.job.externalId)));
    // Boards that gave a twin in this same batch go onto the job that was kept.
    for (const [externalId, boards] of batch.boards) {
      const twinId = twins.ids.get(externalId);
      if (twinId) twins.boards.set(twinId, [...(twins.boards.get(twinId) ?? []), ...boards]);
    }
    await this.addBoards(twins.boards, twins.shown);
    if (userId !== undefined) await this.list(userId, [...new Set(twins.ids.values())]);
    const rest = mapped.filter((m) => !twins.ids.has(m.job.externalId));
    const merged = twins.ids.size + batch.dropped;
    if (rest.length === 0) return { created: 0, updated: 0, merged, ...left };

    const saved = await this.prisma.$transaction(
      rest.map(({ company, job }) => {
        const data = { ...job, companyId: companyIds.get(company.name) ?? 0 };
        // The first posted date stays: a board without a date gives "now" on every fetch.
        const update: Prisma.JobUncheckedUpdateInput = { ...data };
        delete update.postedAt;
        return this.prisma.job.upsert({
          where: { externalId: job.externalId },
          create: data,
          update: expiredIds.has(job.externalId) ? { ...update, postingStatus: 'expired' } : update,
          select: { id: true, alsoOn: true, source: true, provider: true },
        });
      }),
    );
    // Boards that gave a twin in this batch, onto the job saved for it.
    const batchBoards = new Map<string, string[]>();
    const shown = new Map<string, string[]>();
    rest.forEach((m, index) => {
      const row = saved[index];
      const boards = batch.boards.get(m.job.externalId);
      if (!row || !boards) return;
      batchBoards.set(row.id, boards);
      shown.set(row.id, [boardOf(row), ...row.alsoOn.map((name) => name.toLowerCase())]);
    });
    await this.addBoards(batchBoards, shown);
    if (userId !== undefined)
      await this.list(
        userId,
        saved.map((job) => job.id),
      );

    const created = rest.filter((m) => !existingIds.has(m.job.externalId)).length;
    return {
      created,
      updated: rest.length - created,
      merged,
      ...left,
    };
  }

  /** Adds boards to jobs' `alsoOn`, leaving out ones the job already shows. */
  private async addBoards(
    boards: Map<string, string[]>,
    shown: Map<string, string[]>,
  ): Promise<void> {
    for (const [jobId, names] of boards) {
      const have = shown.get(jobId) ?? [];
      const add = [...new Set(names)].filter((name) => !have.includes(name));
      if (add.length === 0) continue;
      await this.prisma.job.update({ where: { id: jobId }, data: { alsoOn: { push: add } } });
    }
  }

  /**
   * New postings that are a job we already have: the same link, or the same company, title and
   * city from another board (or from the same aggregator). Returns, by posting id, the job it is
   * a twin of, and by job the boards to add to its `alsoOn`. Only open jobs count.
   */
  private async findTwins(fresh: MappedJob[]): Promise<{
    ids: Map<string, string>;
    boards: Map<string, string[]>;
    shown: Map<string, string[]>;
  }> {
    const ids = new Map<string, string>();
    const boards = new Map<string, string[]>();
    const shown = new Map<string, string[]>();
    if (fresh.length === 0) return { ids, boards, shown };
    const urls = fresh.map((m) => m.job.url).filter((url): url is string => Boolean(url));
    // The company's first word finds "Zalando SE" for "Zalando" too.
    const firstWords = [
      ...new Set(
        fresh
          .map((m) => m.company.name.trim().split(/\s+/)[0] ?? '')
          .filter((word) => word.length > 0),
      ),
    ];
    const candidates = await this.prisma.job.findMany({
      where: {
        postingStatus: { not: 'expired' },
        OR: [
          ...firstWords.map((word) => ({
            company: { name: { startsWith: word, mode: 'insensitive' as const } },
          })),
          ...(urls.length > 0 ? [{ url: { in: urls } }] : []),
        ],
      },
      select: {
        id: true,
        title: true,
        city: true,
        url: true,
        provider: true,
        source: true,
        alsoOn: true,
        company: { select: { name: true } },
      },
      orderBy: { createdAt: 'asc' },
      take: 5000,
    });
    const byKey = new Map<string, (typeof candidates)[number][]>();
    const byUrl = new Map<string, (typeof candidates)[number]>();
    for (const job of candidates) {
      const key = twinKey(job.company.name, job.title);
      byKey.set(key, [...(byKey.get(key) ?? []), job]);
      const url = sameUrl(job.url);
      if (url && !byUrl.has(url)) byUrl.set(url, job);
    }
    for (const { company, job } of fresh) {
      const url = sameUrl(job.url);
      const twin =
        (url ? byUrl.get(url) : undefined) ??
        byKey
          .get(twinKey(company.name, job.title))
          ?.find((other) => mayBeTwins(other, job) && sameCity(other.city, job.city));
      if (!twin) continue;
      ids.set(job.externalId, twin.id);
      shown.set(twin.id, [boardOf(twin), ...twin.alsoOn.map((name) => name.toLowerCase())]);
      const board = boardOf({ provider: job.provider ?? null, source: job.source });
      const added = boards.get(twin.id) ?? [];
      if (!added.includes(board)) boards.set(twin.id, [...added, board]);
    }
    return { ids, boards, shown };
  }

  /**
   * Puts saved jobs on a user's list. Ones already on it stay as they are. Jobs the user deleted
   * (RemovedJob) are left off, so a search or email alert can't bring them back.
   */
  async list(userId: number, jobIds: string[]): Promise<void> {
    if (jobIds.length === 0) return;
    const removedIds = await this.removedIds(userId);
    const removed = removedIds.length
      ? await this.prisma.job.findMany({
          where: { id: { in: jobIds }, externalId: { in: removedIds } },
          select: { id: true },
        })
      : [];
    const skip = new Set(removed.map((job) => job.id));
    const keep = jobIds.filter((jobId) => !skip.has(jobId));
    if (keep.length === 0) return;
    await this.prisma.userJob.createMany({
      data: keep.map((jobId) => ({ userId, jobId })),
      skipDuplicates: true,
    });
  }

  /** The posting ids of the jobs this user deleted in the last 90 days. */
  private async removedIds(userId: number): Promise<string[]> {
    const rows = await this.prisma.removedJob.findMany({
      where: { userId, removedAt: { gt: forgetBefore() } },
      select: { externalId: true },
    });
    return rows.map((row) => row.externalId);
  }
}

/** The words of a search, split at commas: "frontend, react" gives both. Empty parts are dropped. */
export function searchTerms(search: string | undefined): string[] {
  return (search ?? '')
    .split(',')
    .map((term) => term.trim())
    .filter(Boolean);
}

function buildWhere(filter: JobFilterInput | undefined, userId: number): Prisma.JobWhereInput {
  if (!filter) return {};
  const and: Prisma.JobWhereInput[] = [];
  const inList = <T>(values: T[] | undefined) => (values?.length ? { in: values } : null);

  // "frontend, react" finds jobs that match any of the words (title chips in My Jobs).
  const terms = searchTerms(filter.search);
  if (terms.length) {
    and.push({
      OR: terms.flatMap((term) => [
        { title: { contains: term, mode: 'insensitive' as const } },
        { company: { name: { contains: term, mode: 'insensitive' as const } } },
      ]),
    });
  }
  const companies = inList(filter.companies);
  if (companies) and.push({ company: { name: companies } });
  if (filter.skills?.length) and.push({ skills: { hasSome: filter.skills } });
  if (filter.minSalaryUsd !== undefined) and.push({ salaryMaxUsd: { gte: filter.minSalaryUsd } });
  if (filter.postedAfter) and.push({ postedAt: { gte: filter.postedAfter } });
  if (filter.createdAfter) and.push({ createdAt: { gt: filter.createdAfter } });
  if (filter.inApplyQueue) and.push({ applyQueue: { some: { userId } } });
  if (filter.minFit !== undefined) {
    and.push({ fits: { some: { userId, score: { gte: filter.minFit } } } });
  }

  const lists = {
    seniority: inList(filter.seniorities),
    jobFunction: inList(filter.jobFunctions),
    city: inList(filter.cities),
    countryCode: inList(filter.countryCodes),
    language: inList(filter.languages),
    industry: inList(filter.industries),
    workplace: inList(filter.workplaces),
    visa: inList(filter.visas),
    source: inList(filter.sources),
  };
  for (const [field, condition] of Object.entries(lists)) {
    if (condition) and.push({ [field]: condition });
  }
  // A job found on several boards shows up under each of them.
  if (filter.providers?.length) {
    and.push({
      OR: [{ provider: { in: filter.providers } }, { alsoOn: { hasSome: filter.providers } }],
    });
  }

  if (filter.hideExpired) and.push({ postingStatus: { not: 'expired' } });
  if (filter.hideApplied) {
    and.push({ NOT: { applications: { some: { userId, status: ApplicationStatus.APPLIED } } } });
  }

  const statuses = filter.applicationStatuses ?? [];
  if (statuses.length) {
    // NONE is stored as "no row", so it needs its own condition.
    const stored = statuses.filter((status) => status !== ApplicationStatus.NONE);
    const or: Prisma.JobWhereInput[] = [];
    if (stored.length) or.push({ applications: { some: { userId, status: { in: stored } } } });
    if (stored.length < statuses.length) or.push({ applications: { none: { userId } } });
    and.push({ OR: or });
  }

  return and.length ? { AND: and } : {};
}

function buildOrderBy(sort: JobSortInput | undefined): Prisma.JobOrderByWithRelationInput[] {
  // Always end with id so pages are stable when the sorted values tie.
  const tieBreaker: Prisma.JobOrderByWithRelationInput = { id: 'asc' };
  if (!sort) return [{ postedAt: 'desc' }, tieBreaker];

  const dir = sort.direction;
  const nullsLast = { sort: dir, nulls: 'last' } as const;
  const bySort: Record<JobSortField, Prisma.JobOrderByWithRelationInput[]> = {
    [JobSortField.POSTED_AT]: [{ postedAt: dir }],
    [JobSortField.TITLE]: [{ title: dir }],
    [JobSortField.COMPANY]: [{ company: { name: dir } }],
    [JobSortField.SENIORITY]: [{ seniority: nullsLast }],
    [JobSortField.CITY]: [{ city: nullsLast }],
    [JobSortField.SALARY]: [{ salaryMaxUsd: nullsLast }, { salaryMinUsd: nullsLast }],
    [JobSortField.WORKPLACE]: [{ workplace: nullsLast }],
    // Sorted in findPageByFit instead; never reached.
    [JobSortField.FIT]: [],
  };
  return [...bySort[sort.field], tieBreaker];
}
