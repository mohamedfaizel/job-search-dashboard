import type { AiProvider } from '../generated/prisma/enums';
import type { AiUsage, SplitPrompt } from './ai-providers';
import { AiCallError, completeWithUsage } from './ai-providers';

/** One AI with the user's own key and the model to use. */
export interface AiChoice {
  provider: AiProvider;
  key: string;
  model: string;
}

/** The user's main AI, and the backup asked once when the main one fails. */
export interface AiChoices {
  main: AiChoice;
  backup: AiChoice | null;
}

/** Why the backup was asked, as a short code the bell turns into words. */
export type BackupReason = 'DAILY_LIMIT' | 'BUSY' | 'UNREACHABLE' | 'KEY_REFUSED' | 'TRUNCATED';

/**
 * Whether this failure is one the backup may help with: a daily limit, a busy or unreachable
 * provider, a refused key, or an answer cut off at the size limit (another AI may write shorter). A bad request or an empty answer would fail the same way on the
 * backup, so those don't count.
 */
export function backupReason(error: unknown): BackupReason | null {
  if (!(error instanceof AiCallError)) return null;
  if (error.cause === 'DAILY_LIMIT') return 'DAILY_LIMIT';
  if (error.cause === 'KEY_REFUSED') return 'KEY_REFUSED';
  if (error.cause === 'UNREACHABLE') return 'UNREACHABLE';
  if (error.cause === 'TRUNCATED') return 'TRUNCATED';
  if (error.status !== undefined && error.status >= 500) return 'BUSY';
  return null;
}

/** An answer, who wrote it, and why the backup wrote it (null when the main AI did). */
export interface BackedUpAnswer {
  text: string;
  usage: AiUsage;
  used: AiChoice;
  fellBack: BackupReason | null;
}

/**
 * Asks the main AI; if it fails in a way the backup may help with, asks the backup once with the
 * same prompt. There is no loop and no third try: when the backup fails too, its error goes up.
 */
export async function completeWithBackup(
  ai: AiChoices,
  prompt: string | SplitPrompt,
  options: { maxTokens?: number; timeoutMs?: number } = {},
): Promise<BackedUpAnswer> {
  const { main, backup } = ai;
  try {
    const answer = await completeWithUsage(main.provider, main.key, main.model, prompt, options);
    return { ...answer, used: main, fellBack: null };
  } catch (error) {
    const reason = backupReason(error);
    if (!backup || !reason) throw error;
    const answer = await completeWithUsage(
      backup.provider,
      backup.key,
      backup.model,
      prompt,
      options,
    );
    return { ...answer, used: backup, fellBack: reason };
  }
}
