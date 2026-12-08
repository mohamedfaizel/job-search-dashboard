import { HttpException, Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client';
import { JobSource } from '../generated/prisma/enums';
import { germanRequirement } from '../insights/german';
import { JobPageService } from '../job-page/job-page.service';
import type { JobDraft } from '../job-page/job-posting';
import { jobFromHints, jobFromJsonLd, plainText, readTabTitle } from '../job-page/job-posting';
import { JobsService } from '../jobs/jobs.service';
import { visaSponsorship } from '../jobs/visa';
import { PrismaService } from '../prisma/prisma.service';
import type { AlertRaw } from './alert-jobs.service';
import {
  AlertJobsService,
  mineToSkip,
  SKIP_EXCLUDED_TITLE,
  SKIP_GERMAN_LEVEL,
} from './alert-jobs.service';
import { companyMatches, excludedFor, needsMoreGerman, titleMatches } from './alert-match';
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

type Via = 'JOB_INFO' | 'AI' | 'PAGE' | 'TEXT';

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
    const built = jobFromJsonLd(blocks, input.url);
    const waiting = await this.waiting(userId);
    if (built) {
      // The built-in job info is exact: it never falls back to the page's title.
      const target = this.pick(waiting, input, built, false);
      return target
        ? this.complete(userId, target, built, input, 'JOB_INFO')
        : this.add(userId, built, 'JOB_INFO');
    }
    // No job info built in: your AI key reads the text, else the free reading (no AI).
    const read = await this.pages.fromText(userId, input.url, input.text, () =>
      jobFromHints(input),
    );
    const found = read.draft.title !== '' && read.draft.companyName !== '';
    const aiProblem = read.aiProblem ?? null;
    const target =
      this.pick(waiting, input, null) ?? (found ? this.pick(waiting, input, read.draft) : null);
    if (target) {
      const done =
        read.via === 'AI'
          ? await this.complete(userId, target, read.draft, input, 'AI')
          : await this.complete(userId, target, null, input, 'TEXT');
      done.aiProblem = aiProblem;
      return done;
    }
    if (found) {
      const added = await this.add(userId, read.draft, read.via);
      added.aiProblem = aiProblem;
      return added;
    }
    return {
      jobId: null,
      title: read.draft.title,
      company: read.draft.companyName,
      outcome: 'NEEDS_CHECK',
      via: read.via,
      skipped: false,
      aiProblem,
      draft: { ...read.draft, via: read.via, aiProblem },
    };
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
    byName = true,
  ): Waiting | null {
    const fits = (job: Waiting) =>
      draft
        ? titleMatches(job.title, job.raw.alert.truncated, draft.title) &&
          companyMatches(job.company, draft.companyName)
        : has(input.text, job.company) || has(input.title, job.company);
    const pressed = waiting.find((job) => job.id === input.forJobId);
    if (pressed && (fits(pressed) || (!draft && has(input.text, pressed.title)))) return pressed;
    const byDraft = draft ? waiting.find(fits) : undefined;
    return byDraft ?? (byName ? this.named(waiting, input) : null);
  }

  /**
   * The email job the page names, without reading it: the tab title or heading shows the job's
   * title and the page shows its company. Catches pages the reading got wrong.
   */
  private named(waiting: Waiting[], input: PageCaptureInput): Waiting | null {
    const titles = [input.heading ?? '', readTabTitle(input.title).title].filter(Boolean);
    const named = `${input.title}\n${input.heading ?? ''}`;
    return (
      waiting.find(
        (job) =>
          (titles.some((title) => titleMatches(job.title, job.raw.alert.truncated, title)) ||
            has(named, job.title)) &&
          (has(input.text, job.company) ||
            has(named, job.company) ||
            has(input.company ?? '', job.company)),
      ) ?? null
    );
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
      this.prisma.profile.findUnique({
        where: { userId },
        select: { languages: true, neverTitles: true, skipGerman: true },
      }),
    ]);
    const mine = mineToSkip({
      languages: profile?.languages ?? [],
      neverTitles: profile?.neverTitles ?? [],
      skipGerman: profile?.skipGerman ?? true,
    });
    const excluded = excludedFor(job.raw.alert.subject, searches, mine.never);
    const asked = germanRequirement(ad, null).level;
    const reason = excluded.some((word) => title.toLowerCase().includes(word))
      ? SKIP_EXCLUDED_TITLE
      : needsMoreGerman(asked, mine.myGerman)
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
