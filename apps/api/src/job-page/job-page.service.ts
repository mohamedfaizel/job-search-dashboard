import { BadRequestException, Injectable } from '@nestjs/common';
import { AI_PROVIDERS, AiCallError, completeWithKey } from '../api-keys/ai-providers';
import { ApiKeysService } from '../api-keys/api-keys.service';
import { apiError } from '../common/api-error';
import { PrismaService } from '../prisma/prisma.service';
import type { JobDraft } from './job-posting';
import { draftFromAnswer, extractPrompt, jobFromJsonLd, pageText } from './job-posting';
import { fetchPage, PageError } from './safe-fetch';

export interface ReadPage {
  draft: JobDraft;
  via: 'JOB_INFO' | 'AI';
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
    return { draft: await this.withAi(userId, page.url, pageText(page.html)), via: 'AI' };
  }

  /** True when this user has saved a key for their AI (Claude, OpenAI or Gemini). */
  async hasAiKey(userId: number): Promise<boolean> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { aiProvider: true },
    });
    return (await this.apiKeys.aiKey(userId, AI_PROVIDERS[user.aiProvider].kind)) !== null;
  }

  /**
   * The "+ Job Hunter" button: the page text your browser sent. Same AI step as a link, no
   * fetching. Counts toward the same hourly limit.
   */
  fromText(userId: number, url: string, text: string): Promise<JobDraft> {
    this.countRead(userId);
    return this.withAi(userId, url, text.slice(0, 12_000));
  }

  private countRead(userId: number, now = Date.now()): void {
    const times = (this.recent.get(userId) ?? []).filter((t) => now - t < HOUR_MS);
    if (times.length >= MAX_READS_PER_HOUR) {
      throw apiError(BadRequestException, 'TOO_MANY_PAGES', 'Too many links this hour. Try later.');
    }
    times.push(now);
    this.recent.set(userId, times);
  }

  private async withAi(userId: number, url: string, text: string): Promise<JobDraft> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { aiProvider: true },
    });
    const provider = AI_PROVIDERS[user.aiProvider];
    const saved = await this.apiKeys.aiKey(userId, provider.kind);
    if (!saved) {
      throw apiError(
        BadRequestException,
        'NO_JOB_INFO',
        'This page has no built-in job info. Save your AI key in Settings so the app can read it.',
      );
    }
    if (text.length < 200) {
      throw apiError(BadRequestException, 'NO_JOB_FOUND', 'No job ad found on this page.');
    }
    let answer: string;
    try {
      answer = await completeWithKey(
        user.aiProvider,
        saved.key,
        saved.model ?? provider.defaultModel,
        extractPrompt(url, text),
        { maxTokens: 4096 },
      );
    } catch (error) {
      if (!(error instanceof AiCallError)) throw error;
      throw apiError(BadRequestException, 'AI_CALL_FAILED', error.message, {
        reason: error.message,
      });
    }
    const draft = draftFromAnswer(answer, url);
    if (!draft)
      throw apiError(BadRequestException, 'NO_JOB_FOUND', 'No job ad found on this page.');
    return draft;
  }
}
