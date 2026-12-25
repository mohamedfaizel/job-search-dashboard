'use client';

import { useMemo, useState } from 'react';
import { useAiChat } from './ai-chat';
import { promptParts } from './prompt-parts';

/**
 * Copies a prompt for your AI chat: in one go when it fits, else one part per click (see
 * promptParts). `part` is the part the next click copies, counted from 1; after the last part
 * it starts again at 1.
 */
export function usePromptCopy(prompt: string | undefined) {
  const chat = useAiChat();
  const parts = useMemo(
    () => (prompt ? promptParts(prompt, chat.pasteLimit) : []),
    [prompt, chat.pasteLimit],
  );
  // Which prompt the count belongs to, so a new prompt starts at part 1 again.
  const [state, setState] = useState({ prompt, next: 0 });
  const next = state.prompt === prompt ? state.next : 0;

  /** Copies the next part. Returns whether the copy worked and whether it was the last part. */
  const copyNext = async (): Promise<{ ok: boolean; first: boolean; last: boolean }> => {
    const index = next < parts.length ? next : 0;
    let ok = true;
    try {
      await navigator.clipboard.writeText(parts[index] ?? '');
    } catch {
      ok = false;
    }
    const last = index === parts.length - 1;
    setState({ prompt, next: last ? 0 : index + 1 });
    return { ok, first: index === 0, last };
  };

  return { total: parts.length, part: next + 1, copyNext, chat };
}
