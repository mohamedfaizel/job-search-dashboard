import { afterEach, describe, expect, it, vi } from 'vitest';
import { AiProvider, ApiKeyKind } from '../generated/prisma/enums';
import { AiCallError, checkAiKey, completeWithKey, providerOfKind } from './ai-providers';

const answer = (status: number, body: unknown) =>
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(body, { status }));

afterEach(() => {
  vi.restoreAllMocks();
});

describe('completeWithKey', () => {
  it('asks Claude with the key and joins its text parts', async () => {
    const spy = answer(200, {
      content: [
        { type: 'text', text: 'One ' },
        { type: 'tool_use' },
        { type: 'text', text: 'two' },
      ],
    });
    await expect(completeWithKey(AiProvider.ANTHROPIC, 'sk-ant', 'claude-x', 'Hi')).resolves.toBe(
      'One two',
    );
    const [url, init] = spy.mock.calls[0]!;
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    expect((init!.headers as Record<string, string>)['x-api-key']).toBe('sk-ant');
    expect(JSON.parse(init!.body as string)).toMatchObject({
      model: 'claude-x',
      messages: [{ role: 'user', content: 'Hi' }],
    });
  });

  it('asks OpenAI with a bearer key', async () => {
    const spy = answer(200, { choices: [{ message: { content: 'Hello' } }] });
    await expect(completeWithKey(AiProvider.OPENAI, 'sk-oa', 'gpt-x', 'Hi')).resolves.toBe('Hello');
    const [url, init] = spy.mock.calls[0]!;
    expect(url).toBe('https://api.openai.com/v1/chat/completions');
    expect((init!.headers as Record<string, string>)['Authorization']).toBe('Bearer sk-oa');
  });

  it('says what went wrong in one sentence', async () => {
    answer(401, {});
    await expect(completeWithKey(AiProvider.OPENAI, 'k', 'm', 'Hi')).rejects.toThrow(/refused/);
    answer(500, {});
    await expect(completeWithKey(AiProvider.OPENAI, 'k', 'm', 'Hi')).rejects.toThrow(
      /answered 500/,
    );
    answer(200, { choices: [] });
    await expect(completeWithKey(AiProvider.OPENAI, 'k', 'm', 'Hi')).rejects.toBeInstanceOf(
      AiCallError,
    );
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
    await expect(completeWithKey(AiProvider.ANTHROPIC, 'k', 'm', 'Hi')).rejects.toThrow(
      /not reachable/,
    );
  });

  it('asks Gemini at its OpenAI-style address', async () => {
    const spy = answer(200, { choices: [{ message: { content: 'Hallo' } }] });
    await expect(completeWithKey(AiProvider.GEMINI, 'AIza1', 'gemini-x', 'Hi')).resolves.toBe(
      'Hallo',
    );
    const [url, init] = spy.mock.calls[0]!;
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/openai/chat/completions');
    expect((init!.headers as Record<string, string>)['Authorization']).toBe('Bearer AIza1');
  });

  it("reads Gemini's 400 API_KEY_INVALID as a refused key, and 429 as a daily limit", async () => {
    answer(400, { error: { details: [{ reason: 'API_KEY_INVALID' }] } });
    await expect(completeWithKey(AiProvider.GEMINI, 'k', 'm', 'Hi')).rejects.toThrow(/refused/);
    answer(429, {});
    await expect(completeWithKey(AiProvider.GEMINI, 'k', 'm', 'Hi')).rejects.toThrow(
      /daily limits/,
    );
  });
});

describe('checkAiKey', () => {
  it('finds a Gemini model listed as "models/…"', async () => {
    answer(200, { data: [{ id: 'models/gemini-3.8-flash' }] });
    await expect(checkAiKey(AiProvider.GEMINI, 'k', 'gemini-3.8-flash')).resolves.toBeNull();
    answer(200, { data: [{ id: 'models/gemini-3.8-flash' }] });
    await expect(checkAiKey(AiProvider.GEMINI, 'k', 'gemini-9')).resolves.toMatch(/not available/);
  });

  it('says why a key failed', async () => {
    answer(400, {
      error: { status: 'INVALID_ARGUMENT', details: [{ reason: 'API_KEY_INVALID' }] },
    });
    await expect(checkAiKey(AiProvider.GEMINI, 'k', 'm')).resolves.toMatch(/refused/);
    answer(429, {});
    await expect(checkAiKey(AiProvider.GEMINI, 'k', 'm')).resolves.toMatch(/daily limits/);
    answer(503, {});
    await expect(checkAiKey(AiProvider.GEMINI, 'k', 'm')).resolves.toMatch(/answered 503/);
  });

  it('knows the Gemini key kind', () => {
    expect(providerOfKind(ApiKeyKind.GEMINI)).toBe(AiProvider.GEMINI);
  });
});
