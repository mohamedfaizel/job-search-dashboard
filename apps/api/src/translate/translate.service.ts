import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { completeWithBackup } from '../api-keys/ai-backup';
import { AiCallError } from '../api-keys/ai-providers';
import { ApiKeysService } from '../api-keys/api-keys.service';
import { apiError } from '../common/api-error';
import { listedFor } from '../jobs/listed-for';
import { PrismaService } from '../prisma/prisma.service';
import type { TranslateLanguage } from './translate-prompt';
import {
  cleanTranslation,
  DAILY_TRANSLATIONS,
  isTranslateLanguage,
  translatePrompt,
} from './translate-prompt';
import type { JobTranslationModel } from './translate.model';

const startOfUtcDay = (now: Date) =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

/**
 * "Translate" on the Ad tab, when the browser can't translate by itself: your own AI translates
 * the ad once and the text is saved, so opening it again costs nothing. Scores and kits keep
 * using the original ad.
 */
@Injectable()
export class TranslateService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly keys: ApiKeysService,
  ) {}

  /** The saved translation, or null when there is none yet. */
  async saved(
    userId: number,
    jobId: string,
    language: string,
  ): Promise<JobTranslationModel | null> {
    const lang = this.language(language);
    const row = await this.prisma.jobTranslation.findUnique({
      where: { userId_jobId_language: { userId, jobId, language: lang } },
      select: { jobId: true, language: true, text: true },
    });
    return row;
  }

  /** Translates the ad with your AI (or returns the saved one). */
  async translate(userId: number, jobId: string, language: string): Promise<JobTranslationModel> {
    const lang = this.language(language);
    const saved = await this.saved(userId, jobId, lang);
    if (saved) return saved;
    const job = await this.prisma.job.findFirst({
      where: { id: jobId, ...listedFor(userId) },
      select: { description: true },
    });
    if (!job) throw apiError(NotFoundException, 'JOB_NOT_FOUND', 'Job not found.', { id: jobId });
    const ad = job.description?.trim();
    if (!ad) throw apiError(BadRequestException, 'NO_AD_TEXT', 'This job has no ad text.');
    const ai = await this.keys.aiChoices(userId);
    if (!ai) {
      throw apiError(BadRequestException, 'AI_KEY_MISSING', 'Save your AI key in Settings first');
    }
    const today = await this.prisma.jobTranslation.count({
      where: { userId, createdAt: { gte: startOfUtcDay(new Date()) } },
    });
    if (today >= DAILY_TRANSLATIONS) {
      throw apiError(BadRequestException, 'TRANSLATE_LIMIT', 'Daily translations used up.', {
        max: DAILY_TRANSLATIONS,
      });
    }
    const text = cleanTranslation(await this.ask(ai, translatePrompt(ad, lang)));
    // Two taps at once write the same row: the second one simply overwrites it.
    return this.prisma.jobTranslation.upsert({
      where: { userId_jobId_language: { userId, jobId, language: lang } },
      create: { userId, jobId, language: lang, text },
      update: { text },
      select: { jobId: true, language: true, text: true },
    });
  }

  private async ask(ai: Parameters<typeof completeWithBackup>[0], prompt: string) {
    try {
      return (await completeWithBackup(ai, prompt, { maxTokens: 4000 })).text;
    } catch (error) {
      if (!(error instanceof AiCallError)) throw error;
      throw apiError(BadRequestException, 'AI_CALL_FAILED', error.message, {
        reason: error.message,
      });
    }
  }

  private language(value: string): TranslateLanguage {
    if (!isTranslateLanguage(value)) {
      throw apiError(BadRequestException, 'LANGUAGE_INVALID', 'Pick English or German.');
    }
    return value;
  }
}
