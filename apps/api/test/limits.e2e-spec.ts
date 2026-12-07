import { Redis } from 'ioredis';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { LimitsRedis } from '../src/common/limits/limits-redis';
import { LIMITS, LimitsService } from '../src/common/limits/limits.service';
import { TEST_REDIS_URL } from './env';
import type { TestApp } from './helpers';
import { createTestApp, flushTestRedis, resetDatabase, seedTestUsers } from './helpers';

/** Nothing listens here: Redis "stopped". */
const STOPPED = 'redis://:jobsearch@127.0.0.1:6390/1';

type Failure = { getResponse?: () => { code?: string } };
const codeOf = async (call: Promise<unknown>): Promise<string> => {
  try {
    await call;
    return 'OK';
  } catch (error) {
    return (error as Failure).getResponse?.().code ?? String(error);
  }
};

describe('limits in Redis', () => {
  const opened: LimitsRedis[] = [];
  /** One API copy: its own Redis connection and its own limits. */
  const apiCopy = async (url = TEST_REDIS_URL) => {
    const redis = new LimitsRedis(url);
    opened.push(redis);
    await redis.onModuleInit();
    return { redis, limits: new LimitsService(redis, true) };
  };
  let raw: Redis;

  beforeAll(() => {
    raw = new Redis(TEST_REDIS_URL);
  });
  beforeEach(flushTestRedis);
  afterAll(() => {
    for (const r of opened) r.onModuleDestroy();
    raw.disconnect();
  });

  it('50 login tries at once over 2 API copies allow exactly the limit', async () => {
    const one = await apiCopy();
    const two = await apiCopy();
    const tries = Array.from({ length: 50 }, (_, i) =>
      codeOf((i % 2 ? one : two).limits.logIn('10.0.0.1', 'ann@example.com')),
    );
    const results = await Promise.all(tries);
    expect(results.filter((r) => r === 'OK')).toHaveLength(LIMITS.login.max);
    expect(results.filter((r) => r === 'TOO_MANY_TRIES')).toHaveLength(50 - LIMITS.login.max);
  });

  it('40 pages an hour per user, shared by every API copy', async () => {
    const one = await apiCopy();
    const two = await apiCopy();
    const reads = Array.from({ length: 45 }, (_, i) =>
      codeOf((i % 2 ? one : two).limits.pageRead(7)),
    );
    const results = await Promise.all(reads);
    expect(results.filter((r) => r === 'OK')).toHaveLength(LIMITS.pages.max);
    expect(results.filter((r) => r === 'TOO_MANY_PAGES')).toHaveLength(5);
  });

  it('every key has an expiry and a {jsh} prefix, and none holds an email', async () => {
    const { limits } = await apiCopy();
    const login = await limits.logIn('10.0.0.2', 'Ann@Example.com');
    await limits.signUp('10.0.0.2');
    await limits.pageRead(3);
    const keys = await raw.keys('*');
    expect(keys.sort()).toHaveLength(4);
    for (const key of keys) {
      expect(key.startsWith('{jsh}:lim:')).toBe(true);
      expect(key.toLowerCase()).not.toContain('ann');
      expect(key).not.toContain('example');
      expect(key).not.toContain('10.0.0.2');
      const ttl = await raw.pttl(key);
      expect(ttl).toBeGreaterThan(0);
      expect(ttl).toBeLessThanOrEqual(LIMITS.signUp.windowMs);
    }
    // A correct password removes the login count; the address count stays.
    await limits.loggedIn(login);
    expect(await raw.keys('*')).toHaveLength(3);
  });

  it('a later hit keeps the expiry of the first one (the window does not slide)', async () => {
    const { redis } = await apiCopy();
    const first = await redis.hit('lim:test', 60_000);
    await new Promise((r) => setTimeout(r, 30));
    const second = await redis.hit('lim:test', 60_000);
    expect(first.count).toBe(1);
    expect(second.count).toBe(2);
    expect(second.ttlMs).toBeLessThan(first.ttlMs);
    // A key that lost its expiry (never made by us) gets one back.
    await raw.set('{jsh}:lim:old', '5');
    expect(await redis.hit('lim:old', 1_000)).toEqual({ count: 6, ttlMs: 1_000 });
  });

  it('reports its memory use for Admin › Overview', async () => {
    const { redis } = await apiCopy();
    const old = await raw.config('GET', 'maxmemory');
    try {
      await raw.config('SET', 'maxmemory', '0');
      expect(await redis.health()).toEqual({ ok: true, memoryPercent: null });
      await raw.config('SET', 'maxmemory', '256mb');
      const health = await redis.health();
      expect(health.ok).toBe(true);
      expect(health.memoryPercent).toBeGreaterThanOrEqual(0);
      expect(health.memoryPercent).toBeLessThan(100);
    } finally {
      await raw.config('SET', 'maxmemory', old[1] ?? '0');
    }
  });

  it('with Redis stopped: logins use the fallback, pages are refused, health says down', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { redis, limits } = await apiCopy(STOPPED);
    const login = await limits.logIn('10.0.0.3', 'ann@example.com');
    expect(login.memoryKey).not.toBeNull();
    expect(await codeOf(limits.signUp('10.0.0.3'))).toBe('OK');
    await limits.loggedIn(login);
    expect(await codeOf(limits.pageRead(1))).toBe('LIMITS_UNAVAILABLE');
    expect(await redis.health()).toEqual({ ok: false, memoryPercent: null });
    warn.mockRestore();
  });
});

describe('Redis stopped, whole API', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp({ REDIS_URL: STOPPED });
  });
  afterAll(async () => {
    await t.app.close();
    // The next test file's app must find the real test Redis again.
    process.env['REDIS_URL'] = TEST_REDIS_URL;
  });
  beforeEach(async () => {
    await resetDatabase(t.prisma);
    await seedTestUsers(t.prisma);
  });

  it('page reading says LIMITS_UNAVAILABLE, other calls work, Overview shows Redis down', async () => {
    const read = await t.asUser<unknown>(
      `mutation { readJobPage(url: "https://example.com/job") { title } }`,
    );
    expect(read.errors?.[0]?.extensions?.['apiCode']).toBe('LIMITS_UNAVAILABLE');

    const me = await t.asUser<{ me: { email: string } }>(`query { me { email } }`);
    expect(me.errors).toBeUndefined();
    expect(me.data?.me.email).toBeTruthy();

    const overview = await t.gql<{
      adminOverview: { health: { service: string; state: string; memoryPercent: number | null }[] };
    }>(`query { adminOverview { health { service state memoryPercent } } }`);
    expect(overview.data?.adminOverview.health).toContainEqual({
      service: 'REDIS',
      state: 'DOWN',
      memoryPercent: null,
    });
  });
});
