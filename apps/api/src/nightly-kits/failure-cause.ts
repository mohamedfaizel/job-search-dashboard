import { AiCallError } from '../api-keys/ai-providers';

/**
 * A short, safe code for why an AI call failed, for Admin › Queues: the provider and the HTTP
 * status only, never the error text (it could quote user data). Null when it is not an AI error.
 */
export function failureCause(provider: string, error: unknown): string | null {
  if (!(error instanceof AiCallError)) return null;
  if (error.cause === 'DAILY_LIMIT') return 'AI_LIMIT';
  if (error.cause === 'KEY_REFUSED') return 'KEY_REFUSED';
  if (error.status === undefined) {
    return /not reachable/i.test(error.message) ? 'AI_UNREACHABLE' : 'AI_ERROR';
  }
  return error.status >= 500
    ? `${provider}_BUSY_${String(error.status)}`
    : `AI_ERROR_${String(error.status)}`;
}
