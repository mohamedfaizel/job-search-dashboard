/** The longest wait before a retry: one hour. */
export const MAX_RETRY_DELAY_MS = 60 * 60 * 1000;

/**
 * How long a job waits before its next try, after `attempts` tries so far: base, 2 × base,
 * 4 × base … up to one hour, so a service that is down isn't hammered.
 */
export function retryDelayMs(attempts: number, baseMs: number): number {
  const doublings = Math.max(0, attempts - 1);
  return Math.min(MAX_RETRY_DELAY_MS, baseMs * 2 ** Math.min(doublings, 20));
}

/** A short, safe text for lastError: the message only, never a stack or a long body. */
export function errorText(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  return text.length > 500 ? `${text.slice(0, 497)}...` : text;
}
