import { BadRequestException, Injectable } from '@nestjs/common';
import type { AiChoices } from '../api-keys/ai-backup';
import { completeWithBackup } from '../api-keys/ai-backup';
import { AiCallError } from '../api-keys/ai-providers';
import { ApiKeysService } from '../api-keys/api-keys.service';
import { apiError } from '../common/api-error';
import { LimitsService } from '../common/limits/limits.service';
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
    private readonly apiKeys: ApiKeysService,
    /** Pages read per user an hour (Redis), so the reader can't be used to fetch the web in bulk. */
    private readonly limits: LimitsService,
  ) {}

  async read(userId: number, link: string): Promise<ReadPage> {
    await this.limits.pageRead(userId);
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
  async fromText(
    userId: number,
    url: string,
    text: string,
    free: () => JobDraft,
  ): Promise<ReadPage> {
    await this.limits.pageRead(userId);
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
    const ai = await this.apiKeys.aiChoices(userId);
    if (!ai) return { draft: free(), via: 'PAGE', aiProblem: null };
    try {
      return { draft: await this.withAi(ai, url, text), via: 'AI' };
    } catch (error) {
      if (!(error instanceof AiCallError)) throw error;
      return { draft: free(), via: 'PAGE', aiProblem: error.message };
    }
  }

  private async withAi(ai: AiChoices, url: string, text: string): Promise<JobDraft> {
    if (text.length < 200) {
      throw apiError(BadRequestException, 'NO_JOB_FOUND', 'No job ad found on this page.');
    }
    // Your backup AI gets one try when yours fails. An AiCallError after that goes up to
    // aiElseFree, which falls back to the free reading.
    const { text: answer } = await completeWithBackup(ai, extractPrompt(url, text), {
      maxTokens: 4096,
    });
    const draft = draftFromAnswer(answer, url);
    if (!draft)
      throw apiError(BadRequestException, 'NO_JOB_FOUND', 'No job ad found on this page.');
    return draft;
  }
}
