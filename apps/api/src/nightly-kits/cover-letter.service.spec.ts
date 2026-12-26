import type { BadRequestException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { completeWithBackup } from '../api-keys/ai-backup';
import { AiCallError } from '../api-keys/ai-providers';
import type { ApiKeysService } from '../api-keys/api-keys.service';
import type { InsightsService } from '../insights/insights.service';
import type { PrismaService } from '../prisma/prisma.service';
import { CoverLetterService } from './cover-letter.service';

vi.mock('../api-keys/ai-backup', () => ({ completeWithBackup: vi.fn() }));
const complete = vi.mocked(completeWithBackup);

const AI = { main: { provider: 'GEMINI', key: 'k', model: 'm' }, backup: null };
const PROMPT = { fixed: 'Rules and my resume', job: 'The job ad', master: 'My master resume' };
const REPLY = '=== COVER LETTER ===\nDear team,\nI would like to join.\n=== CHECK ===\nok';

function setup(kitRows = 1) {
  const prisma = { jobResume: { updateMany: vi.fn().mockResolvedValue({ count: kitRows }) } };
  const keys = { aiChoices: vi.fn().mockResolvedValue(AI) };
  const insights = {
    kitPrompt: vi.fn().mockResolvedValue(PROMPT),
    saveJobResume: vi.fn().mockResolvedValue(undefined),
  };
  const service = new CoverLetterService(
    prisma as unknown as PrismaService,
    keys as unknown as ApiKeysService,
    insights as unknown as InsightsService,
  );
  return { prisma, keys, insights, service };
}

/** The error code an apiError carries. */
async function codeOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    const body = (error as BadRequestException).getResponse() as { code: string };
    return body.code;
  }
  throw new Error('did not throw');
}

describe('CoverLetterService', () => {
  beforeEach(() => {
    complete.mockReset();
    complete.mockResolvedValue({ text: REPLY } as Awaited<ReturnType<typeof completeWithBackup>>);
  });

  it('writes only the letter and keeps the job resume as it is', async () => {
    const { prisma, insights, service } = setup();
    await service.write(7, 'job-1');
    expect(insights.kitPrompt).toHaveBeenCalledWith(7, 'job-1', {
      resume: false,
      cover: true,
      answers: false,
    });
    expect(complete).toHaveBeenCalledWith(
      AI,
      { start: PROMPT.fixed, job: PROMPT.job, cache: false },
      expect.objectContaining({ maxTokens: 6000 }),
    );
    expect(prisma.jobResume.updateMany).toHaveBeenCalledWith({
      where: { userId: 7, jobId: 'job-1' },
      data: { coverLetter: 'Dear team,\nI would like to join.' },
    });
    expect(insights.saveJobResume).not.toHaveBeenCalled();
  });

  it('saves the master resume with the letter when the job has no kit yet', async () => {
    const { insights, service } = setup(0);
    await service.write(7, 'job-1');
    expect(insights.saveJobResume).toHaveBeenCalledWith(
      7,
      'job-1',
      expect.stringContaining('My master resume\n=== COVER LETTER ===\nDear team,'),
    );
  });

  it('needs an AI key and a master resume', async () => {
    const noKey = setup();
    noKey.keys.aiChoices.mockResolvedValue(null);
    expect(await codeOf(noKey.service.write(7, 'job-1'))).toBe('AI_KEY_MISSING');

    const noResume = setup();
    noResume.insights.kitPrompt.mockResolvedValue({ ...PROMPT, master: '  ' });
    expect(await codeOf(noResume.service.write(7, 'job-1'))).toBe('MASTER_RESUME_FIRST');
    expect(complete).not.toHaveBeenCalled();
  });

  it('says when the AI failed or wrote no letter, and saves nothing', async () => {
    const { prisma, service } = setup();
    complete.mockRejectedValueOnce(new AiCallError('Daily limit'));
    expect(await codeOf(service.write(7, 'job-1'))).toBe('AI_CALL_FAILED');

    complete.mockResolvedValueOnce({ text: '=== CHECK ===\nok' } as Awaited<
      ReturnType<typeof completeWithBackup>
    >);
    expect(await codeOf(service.write(7, 'job-1'))).toBe('COVER_LETTER_EMPTY');
    expect(prisma.jobResume.updateMany).not.toHaveBeenCalled();
  });

  it('passes other errors on as they are', async () => {
    const { service } = setup();
    complete.mockRejectedValueOnce(new Error('boom'));
    await expect(service.write(7, 'job-1')).rejects.toThrow('boom');
  });
});
