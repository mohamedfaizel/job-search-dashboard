import { afterEach, describe, expect, it, vi } from 'vitest';
import { AiProvider } from '../generated/prisma/enums';
import type { AiChoices } from './ai-backup';
import { backupReason, completeWithBackup } from './ai-backup';
import { AiCallError } from './ai-providers';

const ok = (text: string) =>
  Response.json({ choices: [{ message: { content: text } }], usage: { prompt_tokens: 3 } });

/** Gemini is the main AI, Amazon Nova the backup. */
const ai: AiChoices = {
  main: { provider: AiProvider.GEMINI, key: 'g', model: 'gemini-3.8-flash' },
  backup: { provider: AiProvider.NOVA, key: 'n', model: 'nova-2-lite-v1' },
};

/** The main AI answers `first`; the backup answers "From Nova". Returns the fetch spy. */
function mainAnswers(first: Response | Error) {
  const spy = vi.spyOn(globalThis, 'fetch');
  if (first instanceof Error) spy.mockRejectedValueOnce(first);
  else spy.mockResolvedValueOnce(first);
  spy.mockResolvedValueOnce(ok('From Nova'));
  return spy;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('completeWithBackup', () => {
  it('uses the main AI when it answers, and never asks the backup', async () => {
    const spy = mainAnswers(ok('From Gemini'));
    const answer = await completeWithBackup(ai, 'Hi');
    expect(answer).toMatchObject({ text: 'From Gemini', used: ai.main, fellBack: null });
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['a daily limit', new Response('', { status: 429 }), 'DAILY_LIMIT'],
    ['a busy provider', new Response('', { status: 503 }), 'BUSY'],
    ['a refused key', new Response('', { status: 401 }), 'KEY_REFUSED'],
    ['an unreachable provider', new Error('offline'), 'UNREACHABLE'],
    [
      'an answer cut off at the size limit',
      Response.json({ choices: [{ message: { content: 'Half' }, finish_reason: 'length' }] }),
      'TRUNCATED',
    ],
  ])('asks Amazon Nova once after %s', async (_name, first, reason) => {
    const spy = mainAnswers(first);
    const answer = await completeWithBackup(ai, 'Hi');
    expect(answer).toMatchObject({ text: 'From Nova', used: ai.backup, fellBack: reason });
    expect(spy).toHaveBeenCalledTimes(2);
    expect(spy.mock.calls[1]![0]).toBe('https://api.nova.amazon.com/v1/chat/completions');
  });

  it('does not ask the backup for a bad request: it would fail the same way', async () => {
    const spy = mainAnswers(new Response('', { status: 400 }));
    await expect(completeWithBackup(ai, 'Hi')).rejects.toThrow(/answered 400/);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('throws the main error when there is no backup', async () => {
    const spy = mainAnswers(new Response('', { status: 429 }));
    await expect(completeWithBackup({ ...ai, backup: null }, 'Hi')).rejects.toThrow(/daily/);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('stops after the backup fails too: no third try, no going back', async () => {
    const spy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('', { status: 429 }))
      .mockResolvedValueOnce(new Response('', { status: 503 }));
    await expect(completeWithBackup(ai, 'Hi')).rejects.toThrow(/answered 503/);
    expect(spy).toHaveBeenCalledTimes(2);
  });
});

describe('backupReason', () => {
  it('only counts AI errors the backup may help with', () => {
    expect(backupReason(new Error('x'))).toBeNull();
    expect(backupReason(new AiCallError('empty'))).toBeNull();
    expect(backupReason(Object.assign(new AiCallError('x'), { status: 404 }))).toBeNull();
    expect(backupReason(Object.assign(new AiCallError('x'), { status: 500 }))).toBe('BUSY');
  });
});
