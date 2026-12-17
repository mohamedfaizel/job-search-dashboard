import type { OnModuleInit } from '@nestjs/common';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { apiError } from '../common/api-error';
import type { BackgroundJob, Prisma } from '../generated/prisma/client';
import { checkLink, PageError } from '../job-page/safe-fetch';
import { listedFor } from '../jobs/listed-for';
import { ownerOf } from '../outbox/job-owner';
import { JobRunnerService } from '../outbox/job-runner.service';
import { OutboxService } from '../outbox/outbox.service';
import type { JobContext, JobResult } from '../outbox/outbox.types';
import { PrismaService } from '../prisma/prisma.service';
import { siteOrigin } from './company-pages';
import type { JobPageResult, SearchedPage } from './company-site.service';
import { CompanySiteService } from './company-site.service';
import { ContactInsightService, insightModel } from './contact-insight.service';
import { contactInsight, recommendedIds } from './contact-intelligence';
import type { FoundContact } from './contact-store.service';
import { ContactStore } from './contact-store.service';
import { HunterPeople } from './hunter-people.service';
import { roleKindFromTitle, roleRank } from './indicators';
import { adLines, contactsFromAd } from './job-ad-contacts';
import { jobPageUrl, websiteFromLinks } from './job-page';
import { nameKey } from './name-key';
import { OutreachThreadService } from './outreach/outreach-thread.service';
import type { SetContactRoleInput } from './outreach/outreach.model';
import type {
  AddContactInput,
  JobContactModel,
  JobPeopleModel,
  SetContactStateInput,
} from './people.model';
import { IndicatorLevel } from './people.model';
import { PeopleService } from './people.service';
import { quoteFound } from './quote';
import { ACTIVE_APPLICATION, keptUntil } from './retention';
import { SiteReader } from './site-reader.service';
import { UsageService } from './usage.service';

export const PEOPLE_SEARCH_JOB = 'people-search';

const STOPPED_MESSAGE = 'The search stopped before it finished. Search again.';
const LEVEL_ORDER: Record<IndicatorLevel, number> = { HIGH: 2, MEDIUM: 1, LOW: 0 };

const CONTACT_INCLUDE = {
  contact: {
    include: {
      evidence: { orderBy: { readAt: 'desc' } },
      emailChecks: { orderBy: { checkedAt: 'desc' } },
      jobs: { select: { jobId: true } },
    },
  },
} satisfies Prisma.ContactJobInclude;

/** Longest company website we accept, like the link of a person you add. */
const MAX_WEBSITE_LENGTH = 2000;

type LinkRow = Prisma.ContactJobGetPayload<{ include: typeof CONTACT_INCLUDE }>;

/** The job fields the reasons need. */
type InsightJob = { id: string; title: string; skills: string[]; description: string | null };

/**
 * Finding people for one job (the People tab). "Find people" saves a background job; the
 * runner reads the sources and saves what it finds, and the page polls `jobPeople`. This step
 * reads the job ad itself; company pages come next.
 */
@Injectable()
export class PeopleSearchService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly people: PeopleService,
    private readonly store: ContactStore,
    private readonly outbox: OutboxService,
    private readonly runner: JobRunnerService,
    private readonly sites: CompanySiteService,
    private readonly reader: SiteReader,
    private readonly usage: UsageService,
    private readonly insight: ContactInsightService,
    private readonly threads: OutreachThreadService,
    private readonly hunter: HunterPeople,
  ) {}

  onModuleInit(): void {
    this.runner.register(PEOPLE_SEARCH_JOB, {
      run: (job, ctx) => this.run(job, ctx),
      onDead: (job) => this.markFailed(job, STOPPED_MESSAGE),
    });
  }

  /**
   * Starts a search for this job. Asking again while one runs does nothing new. Each new search
   * counts towards your hourly limit (M2), kept in the database like the AI limit.
   */
  async find(userId: number, jobId: string): Promise<JobPeopleModel> {
    await this.people.assertEnabled(userId);
    await this.listedJob(userId, jobId);
    const current = await this.prisma.peopleSearch.findUnique({
      where: { userId_jobId: { userId, jobId } },
      select: { status: true },
    });
    if (current?.status === 'QUEUED' || current?.status === 'RUNNING') {
      return this.forJob(userId, jobId);
    }
    if ((await this.usage.take(userId, 'SEARCH')) === null) {
      const limit = this.usage.limit('SEARCH');
      throw apiError(
        BadRequestException,
        'PEOPLE_SEARCH_LIMIT',
        `You started ${limit} people searches this hour. Try again later.`,
        { limit },
      );
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.peopleSearch.upsert({
        where: { userId_jobId: { userId, jobId } },
        create: { userId, jobId },
        update: { status: 'QUEUED', error: null, finishedAt: null },
      });
      await this.outbox.enqueue(
        {
          kind: PEOPLE_SEARCH_JOB,
          userId,
          payload: { jobId },
          dedupeKey: `${PEOPLE_SEARCH_JOB}:${userId}:${jobId}`,
          // One search per user at a time: polite to the sites, and no races on one contact.
          lane: `people:${userId}`,
          // A site another search is reading makes this one wait and try again (SiteBusyError).
          maxAttempts: 5,
        },
        tx,
      );
    });
    this.outbox.nudge();
    return this.forJob(userId, jobId);
  }

  /**
   * "Find with Hunter": asks Hunter right now (your own key, 1 of your daily Hunter searches)
   * and puts its line in "Where we looked". The full search asks Hunter only once per search,
   * so this is how you try again after adding or fixing the key. Safe to repeat: a person
   * already saved is found again, not doubled.
   */
  async findWithHunter(userId: number, jobId: string): Promise<JobPeopleModel> {
    await this.people.assertEnabled(userId);
    const job = await this.prisma.job.findFirst({
      where: { id: jobId, ...listedFor(userId) },
      select: { companyId: true, company: { select: { name: true, domain: true } } },
    });
    if (!job) {
      throw apiError(NotFoundException, 'JOB_NOT_FOUND', `Job ${jobId} not found`, { id: jobId });
    }
    const website = await this.websiteFor(userId, job.companyId, job.company.domain);
    const hunter = await this.hunter.search({
      userId,
      jobId,
      companyId: job.companyId,
      companyName: job.company.name,
      website: website?.url ?? '',
      // No background job here: nothing to reuse, and nothing to save for a retry.
      checkpoint: null,
      save: () => Promise.resolve(true),
    });
    if (!hunter.page) {
      throw apiError(
        BadRequestException,
        'HUNTER_KEY_MISSING',
        'Add a Hunter key in Settings first',
      );
    }
    await this.checkMailServers(userId, hunter.contactIds);
    const before = await this.prisma.peopleSearch.findUnique({
      where: { userId_jobId: { userId, jobId } },
      select: { pages: true },
    });
    // Hunter's new line replaces its old one; the other pages stay as the last search left them.
    const pages = [
      ...((before?.pages ?? []) as unknown as SearchedPage[]).filter((p) => p.source !== 'HUNTER'),
      hunter.page,
    ] as unknown as Prisma.InputJsonValue;
    await this.prisma.peopleSearch.upsert({
      where: { userId_jobId: { userId, jobId } },
      create: { userId, jobId, status: 'DONE', pages, finishedAt: new Date() },
      update: { pages },
    });
    return this.forJob(userId, jobId);
  }

  /** Hunter searches left today and the daily limit, for "Today: 3 / 20". */
  async hunterLeft(userId: number): Promise<{ left: number; limit: number }> {
    await this.people.assertEnabled(userId);
    const left = await this.usage.left(userId, 'PROVIDER');
    return { left, limit: this.usage.limit('PROVIDER') };
  }

  /**
   * Runs one search. Safe to run twice: saving the same person or proof again finds what is
   * there (see ContactStore).
   */
  private async run(job: BackgroundJob, ctx: JobContext): Promise<JobResult | undefined> {
    const { stillOwned } = ctx;
    const userId = ownerOf(job);
    const { jobId } = job.payload as { jobId: string };
    if (!(await this.people.enabledFor(userId))) {
      await this.markFailed(job, 'People Intelligence is switched off for your account.');
      return { status: 'failed', error: 'People Intelligence is off for this user' };
    }
    const ad = await this.prisma.job.findFirst({
      where: { id: jobId, ...listedFor(userId) },
      select: {
        url: true,
        raw: true,
        description: true,
        companyId: true,
        company: { select: { name: true, domain: true } },
      },
    });
    if (!ad) {
      await this.markFailed(job, 'This job is no longer on your list.');
      return { status: 'failed', error: 'Job not listed for this user' };
    }
    await this.prisma.peopleSearch.updateMany({
      where: { userId, jobId },
      data: { status: 'RUNNING', startedAt: new Date() },
    });

    const source = adLines(ad.description ?? '').join('\n');
    const url = ad.url ?? '';
    const fromAd: number[] = [];
    for (const person of contactsFromAd(ad.description, ad.company.name)) {
      const id = await this.store.save(userId, jobId, ad.companyId, {
        ...person,
        roleKind: 'JOB_AD',
        source: 'JOB_AD',
        url,
        // Rules copy the ad's own lines, so this holds; it is checked anyway, as for AI.
        quoteMatched: quoteFound(person.quote, source),
        emailState: 'PUBLISHED',
      });
      if (id !== null) fromAd.push(id);
    }

    const run = {
      userId,
      jobId,
      companyId: ad.companyId,
      companyName: ad.company.name,
      stillOwned,
    };
    // The full job page: the saved text is often only a short part of the ad (W1).
    const pageUrl = jobPageUrl(ad);
    const jobPage = pageUrl ? await this.sites.readJobPage(run, pageUrl) : null;

    let website = await this.websiteFor(userId, ad.companyId, ad.company.domain);
    if (!website) website = await this.findWebsite(userId, ad.companyId, ad.company.name, jobPage);
    const site = await this.sites.search({ ...run, website: website?.url ?? '' });
    // The optional paid step, only with your own Hunter key.
    const hunter = await this.hunter.search({
      userId,
      jobId,
      companyId: ad.companyId,
      companyName: ad.company.name,
      website: website?.url ?? '',
      checkpoint: job.checkpoint,
      save: ctx.checkpoint,
    });
    const fromPage = jobPage?.contactIds ?? [];
    await this.checkMailServers(userId, [
      ...fromAd,
      ...fromPage,
      ...site.contactIds,
      ...hunter.contactIds,
    ]);

    const pages: SearchedPage[] = [
      { source: 'JOB_AD', url, found: fromAd.length },
      ...(jobPage ? [jobPage.page] : []),
      ...site.pages,
      ...(hunter.page ? [hunter.page] : []),
    ];
    const failed = pages.some((page) => page.skipped === 'UNREACHABLE');
    await this.prisma.peopleSearch.updateMany({
      where: { userId, jobId },
      data: {
        status: failed ? 'PARTIAL' : 'DONE',
        error: failed ? 'Some company pages could not be read.' : null,
        pages: pages as unknown as Prisma.InputJsonValue,
        finishedAt: new Date(),
      },
    });
    return undefined;
  }

  /**
   * Looks up whether each email's domain has a mail server, once per domain. It says the domain
   * takes email, never that the mailbox exists. A failed lookup saves nothing.
   */
  private async checkMailServers(userId: number, contactIds: number[]): Promise<void> {
    if (contactIds.length === 0) return;
    const contacts = await this.prisma.contact.findMany({
      where: { userId, id: { in: contactIds }, email: { not: null } },
      select: { id: true, email: true },
    });
    const byDomain = new Map<string, boolean | null>();
    for (const contact of contacts) {
      const domain = contact.email?.split('@')[1] ?? '';
      if (!domain) continue;
      if (!byDomain.has(domain)) byDomain.set(domain, await this.reader.mx(domain));
      const found = byDomain.get(domain);
      if (found === null || found === undefined) continue;
      await this.store.addEmailCheck(contact.id, found ? 'MX_FOUND' : 'MX_MISSING', `mx:${domain}`);
    }
  }

  /**
   * The website to read: the one you typed (or the one found for you), else the one we know.
   * An empty saved address means you said the found one was wrong: we use only what we know.
   */
  private async websiteFor(
    userId: number,
    companyId: number,
    domain: string | null,
  ): Promise<{ url: string; yours: boolean; found: boolean } | null> {
    const yours = await this.prisma.companyWebsite.findUnique({
      where: { userId_companyId: { userId, companyId } },
      select: { url: true, found: true },
    });
    if (yours?.url) return { url: yours.url, yours: !yours.found, found: yours.found };
    const known = domain ? siteOrigin(domain) : null;
    return known ? { url: known, yours: false, found: false } : null;
  }

  /**
   * Finds the company's website when nobody knows it: the one the job page's JobPosting data
   * names, else a link whose host holds the company's name. Saved for you only, marked as found,
   * so the People tab asks you to confirm it. Not when you already said a found one was wrong.
   */
  private async findWebsite(
    userId: number,
    companyId: number,
    companyName: string,
    jobPage: JobPageResult | null,
  ): Promise<{ url: string; yours: boolean; found: boolean } | null> {
    if (!jobPage) return null;
    const rejected = await this.prisma.companyWebsite.findUnique({
      where: { userId_companyId: { userId, companyId } },
      select: { url: true },
    });
    if (rejected) return null;
    const candidate = jobPage.website ?? websiteFromLinks(companyName, jobPage.links);
    const origin = candidate ? siteOrigin(candidate) : null;
    if (!origin) return null;
    try {
      checkLink(origin);
    } catch (error) {
      if (!(error instanceof PageError)) throw error;
      return null;
    }
    await this.prisma.companyWebsite.upsert({
      where: { userId_companyId: { userId, companyId } },
      create: { userId, companyId, url: origin, found: true },
      update: { url: origin, found: true },
    });
    return { url: origin, yours: false, found: true };
  }

  /** "Wrong website": forget the one found for you, and don't look for one again. */
  async rejectFoundWebsite(userId: number, jobId: string): Promise<JobPeopleModel> {
    await this.people.assertEnabled(userId);
    const { companyId } = await this.listedJob(userId, jobId);
    await this.prisma.companyWebsite.updateMany({
      where: { userId, companyId, found: true },
      data: { url: '', found: false },
    });
    return this.forJob(userId, jobId);
  }

  /**
   * Saves the company's website for you only (when the job gives none, or a wrong one). The
   * shared company is never changed. An empty value removes yours.
   */
  async setWebsite(userId: number, jobId: string, website: string): Promise<JobPeopleModel> {
    await this.people.assertEnabled(userId);
    const { companyId } = await this.listedJob(userId, jobId);
    if (website.trim() === '') {
      await this.prisma.companyWebsite.deleteMany({ where: { userId, companyId } });
      return this.forJob(userId, jobId);
    }
    // A real address is short; a huge string is never parsed.
    const origin = website.length > MAX_WEBSITE_LENGTH ? null : siteOrigin(website);
    try {
      if (!origin) throw new PageError('BAD_LINK');
      checkLink(origin);
    } catch (error) {
      if (!(error instanceof PageError)) throw error;
      throw apiError(
        BadRequestException,
        'WEBSITE_INVALID',
        'Enter the company website, e.g. acme.de',
      );
    }
    await this.prisma.companyWebsite.upsert({
      where: { userId_companyId: { userId, companyId } },
      create: { userId, companyId, url: origin },
      // Saving it (or ticking the found one) makes it yours.
      update: { url: origin, found: false },
    });
    return this.forJob(userId, jobId);
  }

  private async markFailed(job: BackgroundJob, error: string): Promise<void> {
    const { jobId } = job.payload as { jobId: string };
    await this.prisma.peopleSearch.updateMany({
      where: { userId: job.userId ?? 0, jobId, status: { in: ['QUEUED', 'RUNNING'] } },
      data: { status: 'FAILED', error, finishedAt: new Date() },
    });
  }

  /** The People tab: the search state and the people for this job, best first. */
  async forJob(userId: number, jobId: string, now = new Date()): Promise<JobPeopleModel> {
    await this.people.assertEnabled(userId);
    await this.listedJob(userId, jobId);
    const [search, links] = await Promise.all([
      this.prisma.peopleSearch.findUnique({
        where: { userId_jobId: { userId, jobId } },
        select: { status: true, error: true, finishedAt: true, pages: true },
      }),
      this.prisma.contactJob.findMany({
        where: { userId, jobId },
        include: CONTACT_INCLUDE,
      }),
    ]);
    const job = await this.prisma.job.findUniqueOrThrow({
      where: { id: jobId },
      select: {
        id: true,
        title: true,
        skills: true,
        description: true,
        companyId: true,
        company: { select: { name: true, domain: true } },
      },
    });
    const contacts = await this.toModels(userId, links, job, now);
    const website = await this.websiteFor(userId, job.companyId, job.company.domain);
    return {
      jobId,
      companyName: job.company.name,
      website: website?.url ?? null,
      websiteIsYours: website?.yours ?? false,
      websiteFound: website?.found ?? false,
      search: search && {
        ...search,
        pages: Array.isArray(search.pages) ? (search.pages as unknown as SearchedPage[]) : [],
      },
      contacts,
    };
  }

  /** Keep, Not relevant, or back to New, for this person on this job. */
  async setState(userId: number, input: SetContactStateInput): Promise<boolean> {
    await this.people.assertEnabled(userId);
    const { count } = await this.prisma.contactJob.updateMany({
      where: { userId, contactId: input.contactId, jobId: input.jobId },
      data: { state: input.state },
    });
    if (count === 0) {
      throw apiError(NotFoundException, 'CONTACT_NOT_FOUND', 'This contact is not on this job');
    }
    if (input.state === 'KEPT') {
      // Keeping someone is activity: the 90 days start again.
      await this.prisma.contact.updateMany({
        where: { id: input.contactId, userId },
        data: { lastActivityAt: new Date() },
      });
    }
    return true;
  }

  /**
   * Your correction of a person's role for this job only ("Recruiter", "Not this team"); null
   * goes back to what the proof says. The proof itself never changes. Returns the person as the
   * People tab shows them now.
   */
  async setRole(userId: number, input: SetContactRoleInput): Promise<JobContactModel> {
    await this.people.assertEnabled(userId);
    const { count } = await this.prisma.contactJob.updateMany({
      where: { userId, contactId: input.contactId, jobId: input.jobId },
      data: { roleKindByUser: input.roleKind ?? null },
    });
    if (count === 0) {
      throw apiError(NotFoundException, 'CONTACT_NOT_FOUND', 'This contact is not on this job');
    }
    return this.contactOnJob(userId, input.jobId, input.contactId);
  }

  /** A person you found yourself. Saved with your link as the proof, and kept. */
  async add(userId: number, input: AddContactInput): Promise<JobContactModel> {
    await this.people.assertEnabled(userId);
    const job = await this.listedJob(userId, input.jobId);
    const name = input.name.trim().replace(/\s+/g, ' ');
    const key = nameKey(name);
    if (key.split(' ').length < 2) {
      throw apiError(BadRequestException, 'CONTACT_NAME_INVALID', 'Enter a first and last name');
    }
    const found: FoundContact = {
      name,
      nameKey: key,
      title: input.title?.trim() || null,
      email: input.email?.trim().toLowerCase() || null,
      roleKind: roleKindFromTitle(input.title),
      source: 'USER_ADDED',
      url: input.url.trim(),
      quote: input.note?.trim() || name,
      // We did not read the page, so the words are not checked.
      quoteMatched: false,
      emailState: 'USER_ADDED',
    };
    const id = await this.store.save(userId, input.jobId, job.companyId, found);
    if (id === null) {
      throw apiError(
        BadRequestException,
        'CONTACT_SUPPRESSED',
        'This person is on your "do not contact" list. Unblock them in Settings › Account first.',
      );
    }
    return this.contactOnJob(userId, input.jobId, id);
  }

  private async contactOnJob(
    userId: number,
    jobId: string,
    contactId: number,
  ): Promise<JobContactModel> {
    const people = await this.forJob(userId, jobId);
    const found = people.contacts.find((c) => c.id === contactId);
    if (!found) throw new Error(`Contact ${contactId} is not on job ${jobId}`);
    return found;
  }

  /** A job on your own list; anyone else's job is "not found", like a wrong id. */
  private async listedJob(userId: number, jobId: string) {
    const job = await this.prisma.job.findFirst({
      where: { id: jobId, ...listedFor(userId) },
      select: { companyId: true },
    });
    if (!job) {
      throw apiError(NotFoundException, 'JOB_NOT_FOUND', `Job ${jobId} not found`, { id: jobId });
    }
    return job;
  }

  private async toModels(
    userId: number,
    links: LinkRow[],
    job: InsightJob,
    now: Date,
  ): Promise<JobContactModel[]> {
    if (links.length === 0) return [];
    const jobIds = [...new Set(links.flatMap((l) => l.contact.jobs.map((j) => j.jobId)))];
    const [sameNames, active, threads, recent] = await Promise.all([
      this.insight.sameNames(
        userId,
        links.map((l) => l.contact),
      ),
      this.prisma.application.findMany({
        where: { userId, jobId: { in: jobIds }, status: { in: ACTIVE_APPLICATION } },
        select: { jobId: true },
      }),
      this.threads.summaries(userId, { jobId: job.id }),
      this.threads.recentElsewhere(
        userId,
        links.map((l) => l.contact.id),
        job.id,
        now,
      ),
    ]);
    const activeJobs = new Set(active.map((a) => a.jobId));

    const models = links.map((link): JobContactModel => {
      const { contact, roleKind, roleKindByUser, state, sentAt } = link;
      const insight = insightModel(
        contactInsight(
          {
            name: contact.name,
            title: contact.title,
            roleKind,
            roleKindByUser,
            evidence: contact.evidence,
            lastActivityAt: contact.lastActivityAt,
            job,
          },
          now,
        ),
      );
      const same = sameNames.get(contact.id) ?? [];
      const held = contact.jobs.some((j) => activeJobs.has(j.jobId));
      return {
        id: contact.id,
        name: contact.name,
        title: contact.title,
        email: contact.email,
        roleKind,
        roleKindByUser,
        state,
        ...insight,
        evidence: contact.evidence,
        emailChecks: contact.emailChecks,
        otherJobs: Math.max(0, contact.jobs.length - 1),
        sameNameIds: same.map((s) => s.id),
        sameNames: same,
        possiblySame: same.length,
        keptUntil: keptUntil(contact.lastActivityAt, held),
        sentAt,
        recommended: false,
        threads: threads.get(`${contact.id}:${link.jobId}`) ?? [],
        wroteRecently: recent.get(contact.id) ?? null,
      };
    });
    models.sort(byBestFirst);
    const picked = recommendedIds(models);
    for (const model of models) model.recommended = picked.has(model.id);
    return models;
  }
}

/**
 * Not relevant last; then role relevance (for this job), the kind of role, evidence, and the
 * newest proof. One field after another, never a sum of them.
 */
function byBestFirst(a: JobContactModel, b: JobContactModel): number {
  const hidden = Number(a.state === 'NOT_RELEVANT') - Number(b.state === 'NOT_RELEVANT');
  if (hidden !== 0) return hidden;
  const relevance = LEVEL_ORDER[b.roleRelevance] - LEVEL_ORDER[a.roleRelevance];
  if (relevance !== 0) return relevance;
  const role = roleRank(b.roleKindByUser ?? b.roleKind) - roleRank(a.roleKindByUser ?? a.roleKind);
  if (role !== 0) return role;
  const evidence = LEVEL_ORDER[b.evidenceConfidence] - LEVEL_ORDER[a.evidenceConfidence];
  if (evidence !== 0) return evidence;
  return a.freshnessDays - b.freshnessDays;
}
