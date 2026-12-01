import { BadRequestException, Injectable } from '@nestjs/common';
import { AI_PROVIDERS, AiCallError, completeWithKey } from '../api-keys/ai-providers';
import { ApiKeysService } from '../api-keys/api-keys.service';
import { apiError } from '../common/api-error';
import { PrismaService } from '../prisma/prisma.service';
import type { JobDraft } from './job-posting';
import {
  draftFromAnswer,
  extractPrompt,
  jobFromHtml,
  jobFromJsonLd,
  pageText,
} from './job-posting';
import { fetchPage, PageError } from './safe-fetch';

export interface ReadPage {
  draft: JobDraft;
  /** PAGE: the free reading, without AI. Its title or company may be empty. */
  via: 'JOB_INFO' | 'AI' | 'PAGE';
  /** Why your AI key failed, when the free reading took over. */
  aiProblem?: string | null;
}

const HOUR_MS = 60 * 60 * 1000;
const MAX_READS_PER_HOUR = 40;

const PROBLEM_TEXT: Record<string, string> = {
  BAD_LINK: 'This is not a link to a public web page.',
  BLOCKED_SITE: 'This job site does not allow apps to read its pages.',
  PAGE_UNREACHABLE: 'The page could not be opened.',
  NOT_A_PAGE: 'The link is not a web page.',
};

/**
 * "Auto-add from a link": reads one job ad page the user asked for. First the job info built
 * into the page (no AI cost), else the user's own AI key reads the page text. It only reads,
 * never clicks, signs in or applies.
 */
@Injectable()
export class JobPageService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly apiKeys: ApiKeysService,
  ) {}

  /** Pages read per user in the last hour, so the reader can't be used to fetch the web in bulk. */
  private readonly recent = new Map<number, number[]>();

  async read(userId: number, link: string): Promise<ReadPage> {
    this.countRead(userId);
    let page: { html: string; url: string };
    try {
      page = await fetchPage(link);
    } catch (error) {
      if (error instanceof PageError) {
        throw apiError(BadRequestException, error.problem, PROBLEM_TEXT[error.problem] ?? '');
      }
      throw error;
    }
    const built = jobFromJsonLd(page.html, page.url);
    if (built) return { draft: built, via: 'JOB_INFO' };
    return this.aiElseFree(userId, page.url, pageText(page.html), () =>
      jobFromHtml(page.html, page.url),
    );
  }

  /**
   * The "+ Job Hunter" button: the page text your browser sent. Same AI step as a link, no
   * fetching. Counts toward the same hourly limit.
   */
  fromText(userId: number, url: string, text: string, free: () => JobDraft): Promise<ReadPage> {
    this.countRead(userId);
    return this.aiElseFree(userId, url, text.slice(0, 12_000), free);
  }

  /**
   * Your AI key reads the page. Without a key, or when the key fails (refused, daily limit, no
   * answer), the free reading takes over and says why.
   */
  private async aiElseFree(
    userId: number,
    url: string,
    text: string,
    free: () => JobDraft,
  ): Promise<ReadPage> {
    const ai = await this.aiOf(userId);
    if (!ai) return { draft: free(), via: 'PAGE', aiProblem: null };
    try {
      return { draft: await this.withAi(ai, url, text), via: 'AI' };
    } catch (error) {
      if (!(error instanceof AiCallError)) throw error;
      return { draft: free(), via: 'PAGE', aiProblem: error.message };
    }
  }

  private countRead(userId: number, now = Date.now()): void {
    const times = (this.recent.get(userId) ?? []).filter((t) => now - t < HOUR_MS);
    if (times.length >= MAX_READS_PER_HOUR) {
      throw apiError(BadRequestException, 'TOO_MANY_PAGES', 'Too many links this hour. Try later.');
    }
    times.push(now);
    this.recent.set(userId, times);
  }

  /** The user's AI and their saved key for it, or null without a key. */
  private async aiOf(userId: number) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { aiProvider: true },
    });
    const saved = await this.apiKeys.aiKey(userId, AI_PROVIDERS[user.aiProvider].kind);
    return saved ? { provider: user.aiProvider, key: saved.key, model: saved.model } : null;
  }

  private async withAi(
    ai: NonNullable<Awaited<ReturnType<JobPageService['aiOf']>>>,
    url: string,
    text: string,
  ): Promise<JobDraft> {
    if (text.length < 200) {
      throw apiError(BadRequestException, 'NO_JOB_FOUND', 'No job ad found on this page.');
    }
    // An AiCallError goes up to aiElseFree, which falls back to the free reading.
    const answer = await completeWithKey(
      ai.provider,
      ai.key,
      ai.model ?? AI_PROVIDERS[ai.provider].defaultModel,
      extractPrompt(url, text),
      { maxTokens: 4096 },
    );
    const draft = draftFromAnswer(answer, url);
    if (!draft)
      throw apiError(BadRequestException, 'NO_JOB_FOUND', 'No job ad found on this page.');
    return draft;
  }
}
