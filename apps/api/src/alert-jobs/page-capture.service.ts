import { BadRequestException, HttpException, Injectable } from '@nestjs/common';
import { apiError } from '../common/api-error';
import type { Prisma } from '../generated/prisma/client';
import { JobSource } from '../generated/prisma/enums';
import { germanRequirement } from '../insights/german';
import { JobPageService } from '../job-page/job-page.service';
import type { JobDraft } from '../job-page/job-posting';
import { jobFromJsonLd, plainText } from '../job-page/job-posting';
import { JobsService } from '../jobs/jobs.service';
import { visaSponsorship } from '../jobs/visa';
import { PrismaService } from '../prisma/prisma.service';
import type { AlertRaw } from './alert-jobs.service';
import { AlertJobsService, SKIP_EXCLUDED_TITLE, SKIP_GERMAN_LEVEL } from './alert-jobs.service';
import {
  companyMatches,
  excludedFor,
  germanLevelOf,
  needsMoreGerman,
  titleMatches,
} from './alert-match';
import type { PageCaptureInput } from './page-capture.input';
import type { PageCaptureModel } from './page-capture.model';

/** An email job still without its full ad. */
interface Waiting {
  id: string;
  title: string;
  company: string;
  url: string | null;
  raw: AlertRaw;
}

type Via = 'JOB_INFO' | 'AI' | 'TEXT';

/** The page text as an ad: menus and footers can't be told apart without AI, so it is cut. */
const MAX_TEXT_AD = 20_000;

const has = (text: string, part: string) =>
  part.trim().length > 2 && text.toLowerCase().includes(part.trim().toLowerCase());

/**
 * The "+ Job Hunter" button: the job page open in your browser, sent with one click. It gives a
 * waiting email job its full ad, or adds the page as a new job. The app itself never opens the
 * page: your browser sent what you were looking at.
 */
@Injectable()
export class PageCaptureService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly alerts: AlertJobsService,
    private readonly jobs: JobsService,
    private readonly pages: JobPageService,
  ) {}

  async capture(userId: number, input: PageCaptureInput): Promise<PageCaptureModel> {
    const blocks = input.jsonLd
      .map((block) => `<script type="application/ld+json">${block}</script>`)
      .join('');
    let draft: JobDraft | null = jobFromJsonLd(blocks, input.url);
    let via: Via = 'JOB_INFO';
    const waiting = await this.waiting(userId);
    let target = this.pick(waiting, input, draft);

    if (!draft && (await this.pages.hasAiKey(userId))) {
      draft = await this.pages.fromText(userId, input.url, input.text);
      via = 'AI';
      target ??= this.pick(waiting, input, draft);
    }
    if (target) return this.complete(userId, target, draft, input, draft ? via : 'TEXT');
    if (!draft) {
      throw apiError(
        BadRequestException,
        'NO_JOB_INFO',
        'This page has no built-in job info. Save your AI key in Settings so the app can read it.',
      );
    }
    return this.add(userId, draft, via);
  }

  /** Your email jobs still without their full ad. */
  private async waiting(userId: number): Promise<Waiting[]> {
    const rows = await this.prisma.job.findMany({
      where: {
        source: JobSource.EMAIL_ALERT,
        description: null,
        listedFor: { some: { userId } },
      },
      select: { id: true, title: true, url: true, raw: true, company: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
      take: 500,
    });
    return rows.flatMap((row) => {
      const raw = row.raw as unknown as AlertRaw | null;
      if (!raw?.alert) return [];
      return [{ id: row.id, title: row.title, company: row.company.name, url: row.url, raw }];
    });
  }

  /**
   * The email job this page is for: the one whose "Get it now" you pressed (when the page fits
   * it), else one with the same title and company.
   */
  private pick(
    waiting: Waiting[],
    input: PageCaptureInput,
    draft: JobDraft | null,
  ): Waiting | null {
    const fits = (job: Waiting) =>
      draft
        ? titleMatches(job.title, job.raw.alert.truncated, draft.title) &&
          companyMatches(job.company, draft.companyName)
        : has(input.text, job.company) || has(input.title, job.company);
    const pressed = waiting.find((job) => job.id === input.forJobId);
    if (pressed && (fits(pressed) || (!draft && has(input.text, pressed.title)))) return pressed;
    if (!draft) return null;
    return waiting.find(fits) ?? null;
  }

  private async complete(
    userId: number,
    job: Waiting,
    draft: JobDraft | null,
    input: PageCaptureInput,
    via: Via,
  ): Promise<PageCaptureModel> {
    const description = draft?.description ?? plainText(input.text).slice(0, MAX_TEXT_AD);
    const title = draft?.title ?? job.title;
    const next: AlertRaw = {
      ...job.raw,
      found: { source: 'BROWSER_BUTTON', externalId: '', url: input.url },
    };
    await this.prisma.job.update({
      where: { id: job.id },
      data: {
        title,
        description,
        ...(draft?.city ? { city: draft.city } : {}),
        ...(draft?.countryCode ? { countryCode: draft.countryCode } : {}),
        ...(draft?.workplace ? { workplace: draft.workplace } : {}),
        visa: visaSponsorship(description),
        raw: next as unknown as Prisma.InputJsonValue,
      },
    });
    const skipped = await this.rules(userId, job, title, description);
    return { jobId: job.id, title, company: job.company, outcome: 'COMPLETED', via, skipped };
  }

  /** The same rules as for a free source's ad: title words, then the German level. */
  private async rules(userId: number, job: Waiting, title: string, ad: string): Promise<boolean> {
    const [searches, profile] = await Promise.all([
      this.alerts.searchRules(userId),
      this.prisma.profile.findUnique({ where: { userId }, select: { languages: true } }),
    ]);
    const excluded = excludedFor(job.raw.alert.subject, searches);
    const asked = germanRequirement(ad, null).level;
    const reason = excluded.some((word) => title.toLowerCase().includes(word))
      ? SKIP_EXCLUDED_TITLE
      : needsMoreGerman(asked, germanLevelOf(profile?.languages ?? []))
        ? SKIP_GERMAN_LEVEL
        : null;
    if (reason) await this.alerts.skipJob(userId, job.id, reason);
    return reason !== null;
  }

  private async add(userId: number, draft: JobDraft, via: Via): Promise<PageCaptureModel> {
    const base = { title: draft.title, company: draft.companyName, via, skipped: false };
    try {
      const job = await this.jobs.create(userId, {
        title: draft.title.slice(0, 300),
        companyName: draft.companyName.slice(0, 200),
        url: draft.url,
        ...(draft.city ? { city: draft.city.slice(0, 100) } : {}),
        ...(draft.countryCode ? { countryCode: draft.countryCode } : {}),
        ...(draft.workplace ? { workplace: draft.workplace } : {}),
        ...(draft.description ? { description: draft.description.slice(0, 50_000) } : {}),
      });
      return { ...base, jobId: job.id, outcome: 'ADDED' };
    } catch (error) {
      const body = error instanceof HttpException ? error.getResponse() : null;
      const known = body as { code?: string; params?: Record<string, string | number> } | null;
      if (known?.code !== 'JOB_ALREADY_LISTED') throw error;
      return { ...base, jobId: String(known.params?.['id'] ?? ''), outcome: 'ALREADY' };
    }
  }
}
