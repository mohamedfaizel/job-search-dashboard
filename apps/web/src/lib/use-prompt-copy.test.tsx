import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { usePromptCopy } from './use-prompt-copy';

vi.mock('./ai-chat', () => ({
  useAiChat: () => ({ name: 'Gemini', url: 'https://gemini.google.com/app', pasteLimit: 1500 }),
}));

afterEach(() => {
  vi.restoreAllMocks();
});

function clipboard() {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.assign(navigator, { clipboard: { writeText } });
  return writeText;
}

describe('usePromptCopy', () => {
  it('copies a short prompt in one go', async () => {
    const writeText = clipboard();
    const { result } = renderHook(() => usePromptCopy('Short'));
    expect(result.current.total).toBe(1);
    let copied = { ok: false, first: false, last: false };
    await act(async () => {
      copied = await result.current.copyNext();
    });
    expect(copied).toEqual({ ok: true, first: true, last: true });
    expect(writeText).toHaveBeenCalledWith('Short');
  });

  it('copies a long prompt one part per click, then starts again', async () => {
    const writeText = clipboard();
    const prompt = Array.from({ length: 12 }, () => 'word '.repeat(80)).join('\n\n');
    const { result } = renderHook(() => usePromptCopy(prompt));
    const total = result.current.total;
    expect(total).toBeGreaterThan(1);
    for (let n = 1; n <= total; n += 1) {
      expect(result.current.part).toBe(n);
      await act(async () => {
        await result.current.copyNext();
      });
    }
    expect(result.current.part).toBe(1);
    expect(writeText).toHaveBeenCalledTimes(total);
  });

  it('says when the copy was blocked', async () => {
    Object.assign(navigator, { clipboard: { writeText: vi.fn().mockRejectedValue(new Error()) } });
    const { result } = renderHook(() => usePromptCopy('Short'));
    let copied = { ok: true, first: false, last: false };
    await act(async () => {
      copied = await result.current.copyNext();
    });
    expect(copied.ok).toBe(false);
  });

  it('starts at part 1 again for a new prompt, and has no parts without one', () => {
    const { result, rerender } = renderHook(({ text }) => usePromptCopy(text), {
      initialProps: { text: undefined as string | undefined },
    });
    expect(result.current.total).toBe(0);
    rerender({ text: 'New' });
    expect(result.current.part).toBe(1);
  });
});
