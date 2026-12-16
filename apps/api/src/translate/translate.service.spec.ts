import type { BadRequestException } from '@nestjs/common';
import { NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { completeWithBackup } from '../api-keys/ai-backup';
import { AiCallError } from '../api-keys/ai-providers';
import type { ApiKeysService } from '../api-keys/api-keys.service';
import type { PrismaService } from '../prisma/prisma.service';
import { cleanTranslation, DAILY_TRANSLATIONS, translatePrompt } from './translate-prompt';
import { TranslateService } from './translate.service';

vi.mock('../api-keys/ai-backup', () => ({ completeWithBackup: vi.fn() }));
const complete = vi.mocked(completeWithBackup);

const AI = { main: { provider: 'GEMINI', key: 'k', model: 'm' }, backup: null };

function setup() {
  const prisma = {
    jobTranslation: {
      findUnique: vi.fn().mockResolvedValue(null),
      count: vi.fn().mockResolvedValue(0),
      upsert: vi.fn(({ create }: { create: { jobId: string; language: string; text: string } }) =>
        Promise.resolve({ jobId: create.jobId, language: create.language, text: create.text }),
      ),
    },
    job: { findFirst: vi.fn().mockResolvedValue({ description: 'Wir suchen dich.' }) },
  };
  const keys = { aiChoices: vi.fn().mockResolvedValue(AI) };
  const service = new TranslateService(
    prisma as unknown as PrismaService,
    keys as unknown as ApiKeysService,
  );
  return { prisma, keys, service };
}

/** The error code an apiError carries. */
async function codeOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    const body = (error as BadRequestException).getResponse() as { code: string };
    return body.code;
  }
  return 'none';
}

describe('TranslateService', () => {
  beforeEach(() => {
    complete.mockReset();
  });

  it('returns the saved translation without asking the AI', async () => {
    const { prisma, service } = setup();
    prisma.jobTranslation.findUnique.mockResolvedValue({ jobId: 'j', language: 'en', text: 'Hi' });
    await expect(service.translate(1, 'j', 'en')).resolves.toEqual({
      jobId: 'j',
      language: 'en',
      text: 'Hi',
    });
    expect(complete).not.toHaveBeenCalled();
  });

  it('translates with the AI once and saves it', async () => {
    const { prisma, service } = setup();
    complete.mockResolvedValue({
      text: '```\nWe are looking for you.\n```',
      usage: { input: 1, output: 1 },
      used: AI.main,
      fellBack: null,
    } as never);
    await expect(service.translate(1, 'j', 'en')).resolves.toEqual({
      jobId: 'j',
      language: 'en',
      text: 'We are looking for you.',
    });
    expect(prisma.job.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ id: 'j' }) as unknown }),
    );
    expect(prisma.jobTranslation.upsert).toHaveBeenCalledTimes(1);
  });

  it('refuses a language the app does not have', async () => {
    const { service } = setup();
    expect(await codeOf(service.saved(1, 'j', 'fr'))).toBe('LANGUAGE_INVALID');
  });

  it('refuses a job that is not yours', async () => {
    const { prisma, service } = setup();
    prisma.job.findFirst.mockResolvedValue(null);
    await expect(service.translate(1, 'j', 'en')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('refuses a job without ad text', async () => {
    const { prisma, service } = setup();
    prisma.job.findFirst.mockResolvedValue({ description: '  ' });
    expect(await codeOf(service.translate(1, 'j', 'en'))).toBe('NO_AD_TEXT');
  });

  it('asks for an AI key when there is none', async () => {
    const { keys, service } = setup();
    keys.aiChoices.mockResolvedValue(null);
    expect(await codeOf(service.translate(1, 'j', 'en'))).toBe('AI_KEY_MISSING');
  });

  it('stops at the daily limit', async () => {
    const { prisma, service } = setup();
    prisma.jobTranslation.count.mockResolvedValue(DAILY_TRANSLATIONS);
    expect(await codeOf(service.translate(1, 'j', 'de'))).toBe('TRANSLATE_LIMIT');
    expect(complete).not.toHaveBeenCalled();
  });

  it('turns an AI failure into AI_CALL_FAILED', async () => {
    const { service } = setup();
    complete.mockRejectedValue(new AiCallError('busy'));
    expect(await codeOf(service.translate(1, 'j', 'en'))).toBe('AI_CALL_FAILED');
  });

  it('passes other errors on', async () => {
    const { service } = setup();
    complete.mockRejectedValue(new Error('boom'));
    await expect(service.translate(1, 'j', 'en')).rejects.toThrow('boom');
  });
});

describe('translate prompt', () => {
  it('names the language and cuts long ads', () => {
    const prompt = translatePrompt('x'.repeat(20_000), 'de');
    expect(prompt).toContain('into German');
    expect(prompt.length).toBeLessThan(13_000);
  });

  it('drops the ad tags the AI may echo', () => {
    expect(cleanTranslation('<job_ad>\nHallo\n</job_ad>')).toBe('Hallo');
    expect(cleanTranslation('  Hallo  ')).toBe('Hallo');
  });
});
