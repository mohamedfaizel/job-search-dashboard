import { describe, expect, it } from 'vitest';
import { DEFAULT_REDIS_URL, redisUrl } from './redis-config';

describe('redisUrl', () => {
  it('uses REDIS_URL, else the pnpm db:up default', () => {
    expect(redisUrl({ REDIS_URL: ' redis://:pw@cache:6379 ' })).toBe('redis://:pw@cache:6379');
    expect(redisUrl({ REDIS_URL: ' ' })).toBe(DEFAULT_REDIS_URL);
    expect(redisUrl({})).toBe(DEFAULT_REDIS_URL);
  });
});
