import { describe, expect, it } from 'vitest';
import { errorText, MAX_RETRY_DELAY_MS, retryDelayMs } from './backoff';

describe('retryDelayMs', () => {
  it('doubles the wait after each try', () => {
    expect(retryDelayMs(1, 30_000)).toBe(30_000);
    expect(retryDelayMs(2, 30_000)).toBe(60_000);
    expect(retryDelayMs(3, 30_000)).toBe(120_000);
  });

  it('never waits longer than an hour, even after many tries', () => {
    expect(retryDelayMs(50, 30_000)).toBe(MAX_RETRY_DELAY_MS);
  });

  it('treats 0 tries like the first', () => {
    expect(retryDelayMs(0, 1_000)).toBe(1_000);
  });
});

describe('errorText', () => {
  it('keeps the message of an error, and text as it is', () => {
    expect(errorText(new Error('boom'))).toBe('boom');
    expect(errorText('plain')).toBe('plain');
  });

  it('shortens a long message', () => {
    const text = errorText(new Error('x'.repeat(2_000)));
    expect(text).toHaveLength(500);
    expect(text.endsWith('...')).toBe(true);
  });
});
