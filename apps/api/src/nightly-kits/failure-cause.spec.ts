import { describe, expect, it } from 'vitest';
import { AiCallError } from '../api-keys/ai-providers';
import { failureCause } from './failure-cause';

const withStatus = (status: number) => Object.assign(new AiCallError('x'), { status });

describe('failureCause', () => {
  it('names the provider for a busy answer', () => {
    expect(failureCause('GEMINI', withStatus(503))).toBe('GEMINI_BUSY_503');
  });
  it('keeps other statuses without the provider', () => {
    expect(failureCause('OPENAI', withStatus(400))).toBe('AI_ERROR_400');
  });
  it('knows a limit and a refused key', () => {
    expect(failureCause('OPENAI', new AiCallError('x', { cause: 'DAILY_LIMIT' }))).toBe('AI_LIMIT');
    expect(failureCause('OPENAI', new AiCallError('x', { cause: 'KEY_REFUSED' }))).toBe(
      'KEY_REFUSED',
    );
  });
  it('tells an unreachable provider and other AI errors apart', () => {
    expect(failureCause('OPENAI', new AiCallError('The AI provider is not reachable.'))).toBe(
      'AI_UNREACHABLE',
    );
    expect(failureCause('OPENAI', new AiCallError('empty'))).toBe('AI_ERROR');
  });
  it('is null for errors that are not from the AI call', () => {
    expect(failureCause('OPENAI', new Error('boom'))).toBeNull();
  });
});
