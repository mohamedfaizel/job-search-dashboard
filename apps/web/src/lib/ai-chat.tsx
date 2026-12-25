'use client';

import type { AiProvider, ApiKeyKind } from '@jobsearch/data';
import { useMe } from '@jobsearch/data';
import type { AbstractIntlMessages } from 'next-intl';
import { NextIntlClientProvider, useLocale, useMessages, useTimeZone } from 'next-intl';
import type { ReactNode } from 'react';
import { useMemo } from 'react';

/** An AI chat: its name, the page to open, and how many characters one paste may hold. */
export interface AiChat {
  name: string;
  url: string;
  /** A longer prompt is copied in parts (see promptParts). */
  pasteLimit: number;
}

/**
 * The AI chat each provider's copy-and-open buttons open (Settings > API keys picks one). The
 * Gemini and Nova web chats cut long pastes, so their prompts come in parts; Claude and ChatGPT
 * take a whole Apply kit prompt.
 */
export const AI_CHATS: Record<AiProvider, AiChat> = {
  ANTHROPIC: { name: 'Claude', url: 'https://claude.ai/new', pasteLimit: 150_000 },
  OPENAI: { name: 'ChatGPT', url: 'https://chatgpt.com/', pasteLimit: 100_000 },
  GEMINI: { name: 'Gemini', url: 'https://gemini.google.com/app', pasteLimit: 10_000 },
  NOVA: { name: 'Amazon Nova', url: 'https://nova.amazon.com/', pasteLimit: 10_000 },
};

/** The saved keys that are AI keys (any of them makes "write with my key" work). */
export const AI_KEY_KINDS: readonly ApiKeyKind[] = ['ANTHROPIC', 'OPENAI', 'GEMINI', 'NOVA'];

/** Your AI chat: its name for the texts and the page the copy-and-open buttons open. */
export function useAiChat(): AiChat {
  const { data: user } = useMe();
  return AI_CHATS[user?.aiProvider ?? 'ANTHROPIC'];
}

/** Every text with {ai} gets the chat's name ("Paste {ai}’s reply" → "Paste ChatGPT’s reply"). */
export function withAiName(messages: AbstractIntlMessages, name: string): AbstractIntlMessages {
  const named: AbstractIntlMessages = {};
  for (const [key, value] of Object.entries(messages)) {
    named[key] =
      typeof value === 'string' ? value.replaceAll('{ai}', name) : withAiName(value, name);
  }
  return named;
}

/**
 * Fills {ai} in all texts below it once, so no component has to pass the chat's name to each
 * text. The app frame puts it around every logged-in page.
 */
export function AiNameIntl({ children }: { children: ReactNode }) {
  const messages = useMessages();
  const locale = useLocale();
  const timeZone = useTimeZone();
  const { name } = useAiChat();
  const named = useMemo(() => withAiName(messages, name), [messages, name]);
  return (
    <NextIntlClientProvider
      locale={locale}
      messages={named}
      {...(timeZone === undefined ? {} : { timeZone })}
    >
      {children}
    </NextIntlClientProvider>
  );
}
