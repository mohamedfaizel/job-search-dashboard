import { BadRequestException, Injectable } from '@nestjs/common';
import { completeWithBackup } from '../api-keys/ai-backup';
import { AiCallError } from '../api-keys/ai-providers';
import { ApiKeysService } from '../api-keys/api-keys.service';
import { apiError } from '../common/api-error';
import { InsightsService } from '../insights/insights.service';
import { splitReply } from '../insights/prompt';
import { PrismaService } from '../prisma/prisma.service';

/** A cover letter is short: this is plenty, also with the part Gemini spends thinking. */
const COVER_MAX_TOKENS = 6_000;
/** One letter takes well under a minute; this leaves room for a slow free key. */
const COVER_TIMEOUT_MS = 2 * 60 * 1000;

/**
 * Writes the cover letter of one job when you click CL, with your own AI key. Most jobs don't ask
 * for a letter, so Autopilot no longer writes one by default: this writes it only when you need
 * it. The job's resume stays as it is.
 */
@Injectable()
export class CoverLetterService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly apiKeys: ApiKeysService,
    private readonly insights: InsightsService,
  ) {}

  async write(userId: number, jobId: string): Promise<void> {
    const ai = await this.apiKeys.aiChoices(userId);
    if (!ai) {
      throw apiError(BadRequestException, 'AI_KEY_MISSING', 'Save your AI key in Settings first');
    }
    const prompt = await this.insights.kitPrompt(userId, jobId, {
      resume: false,
      cover: true,
      answers: false,
    });
    if (!prompt.master.trim()) {
      throw apiError(BadRequestException, 'MASTER_RESUME_FIRST', 'Add your master resume first');
    }
    let text: string;
    try {
      // Your backup AI takes over when yours hits its limit, is busy or stops too early.
      text = (
        await completeWithBackup(
          ai,
          { start: prompt.fixed, job: prompt.job, cache: false },
          { maxTokens: COVER_MAX_TOKENS, timeoutMs: COVER_TIMEOUT_MS },
        )
      ).text;
    } catch (error) {
      if (!(error instanceof AiCallError)) throw error;
      throw apiError(BadRequestException, 'AI_CALL_FAILED', error.message, {
        reason: error.message,
      });
    }
    // The reply has no resume part: put an empty one first, so the reply splits as usual.
    const letter = splitReply(`=== RESUME ===\n\n${text}`).coverLetter;
    if (!letter) {
      throw apiError(
        BadRequestException,
        'COVER_LETTER_EMPTY',
        'The AI reply had no cover letter in it. Try again.',
      );
    }
    const { count } = await this.prisma.jobResume.updateMany({
      where: { userId, jobId },
      data: { coverLetter: letter },
    });
    // No kit yet: your master resume becomes this job's resume, so the CV downloads too.
    if (count === 0) {
      await this.insights.saveJobResume(
        userId,
        jobId,
        `=== RESUME ===\n${prompt.master}\n=== COVER LETTER ===\n${letter}`,
      );
    }
  }
}
