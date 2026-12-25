import { afterEach, describe, expect, it, vi } from 'vitest';
import { AiProvider, ApiKeyKind } from '../generated/prisma/enums';
import {
  AI_PROVIDERS,
  AiCallError,
  checkAiKey,
  completeWithKey,
  providerOfKind,
} from './ai-providers';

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

  it('sends its size limit to every AI, with the name each one reads', async () => {
    const spy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(() =>
        Promise.resolve(
          Response.json({ choices: [{ message: { content: 'Hi' }, finish_reason: 'stop' }] }),
        ),
      );
    await completeWithKey(AiProvider.GEMINI, 'g', 'gemini-x', 'Hi', { maxTokens: 900 });
    await completeWithKey(AiProvider.OPENAI, 'o', 'gpt-x', 'Hi', { maxTokens: 800 });
    const bodies = spy.mock.calls.map(
      ([, init]) => JSON.parse(init!.body as string) as Record<string, unknown>,
    );
    expect(bodies[0]).toMatchObject({ max_tokens: 900 });
    expect(bodies[1]).toMatchObject({ max_completion_tokens: 800 });
  });

  it('refuses an answer cut off at the size limit, so half a kit is never saved', async () => {
    answer(200, { choices: [{ message: { content: 'Half' }, finish_reason: 'length' }] });
    await expect(completeWithKey(AiProvider.GEMINI, 'g', 'gemini-x', 'Hi')).rejects.toMatchObject({
      cause: 'TRUNCATED',
    });
    vi.restoreAllMocks();
    answer(200, { content: [{ type: 'text', text: 'Half' }], stop_reason: 'max_tokens' });
    await expect(completeWithKey(AiProvider.ANTHROPIC, 'a', 'claude-x', 'Hi')).rejects.toThrow(
      AiCallError,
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

describe('Amazon Nova', () => {
  it('asks Nova at its OpenAI-style address with a bearer key', async () => {
    const spy = answer(200, {
      choices: [{ message: { content: 'Hallo' } }],
      usage: { prompt_tokens: 7, completion_tokens: 2 },
    });
    await expect(completeWithKey(AiProvider.NOVA, 'nova-k', 'nova-2-lite-v1', 'Hi')).resolves.toBe(
      'Hallo',
    );
    const [url, init] = spy.mock.calls[0]!;
    expect(url).toBe('https://api.nova.amazon.com/v1/chat/completions');
    expect((init!.headers as Record<string, string>)['Authorization']).toBe('Bearer nova-k');
    expect(JSON.parse(init!.body as string)).toMatchObject({ model: 'nova-2-lite-v1' });
  });

  it('knows the Nova key kind and its default model', () => {
    expect(providerOfKind(ApiKeyKind.NOVA)).toBe(AiProvider.NOVA);
    expect(AI_PROVIDERS[AiProvider.NOVA].defaultModel).toBe('nova-2-lite-v1');
  });

  it('checks a Nova key by its model list', async () => {
    const spy = answer(200, { data: [{ id: 'nova-2-lite-v1' }, { id: 'nova-pro-v1' }] });
    await expect(checkAiKey(AiProvider.NOVA, 'k', 'nova-2-lite-v1')).resolves.toBeNull();
    expect(spy.mock.calls[0]![0]).toBe('https://api.nova.amazon.com/v1/models');
    answer(200, { data: [{ id: 'nova-2-lite-v1' }] });
    await expect(checkAiKey(AiProvider.NOVA, 'k', 'nova-9')).resolves.toMatch(/not available/);
    answer(429, {});
    await expect(checkAiKey(AiProvider.NOVA, 'k', 'm')).resolves.toMatch(/daily limits/);
  });

  /** Answers the model list with 404, then the one-word question with `status` and `body`. */
  const noModelList = (status: number, body: unknown) =>
    vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('', { status: 404 }))
      .mockResolvedValueOnce(Response.json(body, { status }));

  it('asks one tiny question when Nova has no model list', async () => {
    const spy = noModelList(200, { choices: [{ message: { content: 'H' } }] });
    await expect(checkAiKey(AiProvider.NOVA, 'k', 'nova-2-lite-v1')).resolves.toBeNull();
    const [url, init] = spy.mock.calls[1]!;
    expect(url).toBe('https://api.nova.amazon.com/v1/chat/completions');
    expect(JSON.parse(init!.body as string)).toMatchObject({ max_tokens: 1 });
  });

  it('reads the tiny question: refused key, unknown model, limit, other', async () => {
    noModelList(401, {});
    await expect(checkAiKey(AiProvider.NOVA, 'k', 'm')).resolves.toMatch(/refused/);
    noModelList(404, {});
    await expect(checkAiKey(AiProvider.NOVA, 'k', 'nova-9')).resolves.toBe(
      'The model "nova-9" is not available for this key.',
    );
    noModelList(400, { error: { message: 'Unknown model nova-9' } });
    await expect(checkAiKey(AiProvider.NOVA, 'k', 'nova-9')).resolves.toMatch(/not available/);
    noModelList(429, {});
    await expect(checkAiKey(AiProvider.NOVA, 'k', 'm')).resolves.toMatch(/daily limits/);
    noModelList(500, {});
    await expect(checkAiKey(AiProvider.NOVA, 'k', 'm')).resolves.toMatch(/answered 500/);
  });

  it('says when Nova is not reachable for the tiny question', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('', { status: 404 }))
      .mockRejectedValueOnce(new Error('offline'));
    await expect(checkAiKey(AiProvider.NOVA, 'k', 'm')).resolves.toBe(
      'api.nova.amazon.com is not reachable. Try again in a minute.',
    );
  });
});
