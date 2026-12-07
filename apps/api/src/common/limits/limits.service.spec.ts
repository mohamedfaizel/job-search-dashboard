import { describe, expect, it } from 'vitest';
import type { Count, Counter } from './counter';
import { CounterUnavailable } from './counter';
import { LIMITS, LimitsService } from './limits.service';

/** A counter like the Redis one, in memory, that can be switched "down". */
class FakeCounter implements Counter {
  readonly counts = new Map<string, { count: number; ends: number }>();
  down = false;
  now = 0;

  hit(key: string, windowMs: number): Promise<Count> {
    if (this.down) return Promise.reject(new CounterUnavailable(new Error('down')));
    const old = this.counts.get(key);
    const entry = old && old.ends > this.now ? old : { count: 0, ends: this.now + windowMs };
    entry.count += 1;
    this.counts.set(key, entry);
    return Promise.resolve({ count: entry.count, ttlMs: entry.ends - this.now });
  }

  clear(key: string): Promise<void> {
    if (this.down) return Promise.reject(new CounterUnavailable(new Error('down')));
    this.counts.delete(key);
    return Promise.resolve();
  }
}

/** The error code a call failed with, or 'OK'. */
const code = async (call: Promise<unknown>): Promise<string> => {
  try {
    await call;
    return 'OK';
  } catch (error) {
    const body = (error as { getResponse?: () => { code?: string } }).getResponse?.();
    return body?.code ?? String(error);
  }
};

const setup = (authOn = true) => {
  const counter = new FakeCounter();
  return { counter, limits: new LimitsService(counter, authOn, () => counter.now) };
};

describe('LimitsService login tries', () => {
  it('allows 10 tries per email and address in 15 minutes, then says how long to wait', async () => {
    const { counter, limits } = setup();
    for (let i = 0; i < LIMITS.login.max; i++) {
      expect(await code(limits.logIn('1.2.3.4', 'Ann@Example.com'))).toBe('OK');
    }
    const error = await limits.logIn('1.2.3.4', ' ann@example.com ').catch((e: unknown) => e);
    expect((error as { getResponse: () => object }).getResponse()).toMatchObject({
      code: 'TOO_MANY_TRIES',
      params: { minutes: 15 },
    });
    // Another email from the same address still works.
    expect(await code(limits.logIn('1.2.3.4', 'bob@example.com'))).toBe('OK');
    // After the window, the count starts again.
    counter.now += LIMITS.login.windowMs;
    expect(await code(limits.logIn('1.2.3.4', 'ann@example.com'))).toBe('OK');
  });

  it('allows 50 tries per address over any emails', async () => {
    const { limits } = setup();
    for (let i = 0; i < LIMITS.address.max; i++) {
      expect(await code(limits.logIn('5.6.7.8', `u${String(i)}@x.de`))).toBe('OK');
    }
    expect(await code(limits.logIn('5.6.7.8', 'new@x.de'))).toBe('TOO_MANY_TRIES');
  });

  it('a correct password clears the count for that email', async () => {
    const { limits } = setup();
    let last = await limits.logIn('1.1.1.1', 'ann@x.de');
    for (let i = 1; i < LIMITS.login.max; i++) last = await limits.logIn('1.1.1.1', 'ann@x.de');
    await limits.loggedIn(last);
    expect(await code(limits.logIn('1.1.1.1', 'ann@x.de'))).toBe('OK');
  });

  it('keys hold a hash, never the email or the address', async () => {
    const { counter, limits } = setup();
    await limits.logIn('9.9.9.9', 'ann@example.com');
    await limits.signUp('9.9.9.9');
    const keys = [...counter.counts.keys()];
    expect(keys).toHaveLength(3);
    for (const key of keys) {
      expect(key).toMatch(/^lim:(login|addr|signup):[0-9a-f]{64}$/);
      expect(key).not.toMatch(/ann|example|9\.9/);
    }
  });

  it('counts nothing when switched off (tests)', async () => {
    const { counter, limits } = setup(false);
    for (let i = 0; i < 60; i++) await limits.logIn('1.1.1.1', 'a@x.de');
    for (let i = 0; i < 5; i++) await limits.signUp('1.1.1.1');
    expect(counter.counts.size).toBe(0);
  });

  it('falls back to this copy’s own limit when Redis is down', async () => {
    const { counter, limits } = setup();
    counter.down = true;
    let last = await limits.logIn('2.2.2.2', 'ann@x.de');
    expect(last.memoryKey).not.toBeNull();
    for (let i = 1; i < LIMITS.login.max; i++) last = await limits.logIn('2.2.2.2', 'ann@x.de');
    expect(await code(limits.logIn('2.2.2.2', 'ann@x.de'))).toBe('TOO_MANY_TRIES');
    // A correct login still clears the fallback count, even with Redis down.
    await limits.loggedIn(last);
    expect(await code(limits.logIn('2.2.2.2', 'ann@x.de'))).toBe('OK');
  });

  it('passes other errors on', async () => {
    const { counter, limits } = setup();
    counter.hit = () => Promise.reject(new Error('bug'));
    counter.clear = () => Promise.reject(new Error('bug'));
    expect(await code(limits.logIn('1.1.1.1', 'a@x.de'))).toBe('Error: bug');
    expect(await code(limits.signUp('1.1.1.1'))).toBe('Error: bug');
    expect(await code(limits.pageRead(1))).toBe('Error: bug');
    expect(await code(limits.loggedIn({ key: 'k', memoryKey: null }))).toBe('Error: bug');
  });
});

describe('LimitsService sign-ups', () => {
  it('allows 3 accounts an hour from one address', async () => {
    const { limits } = setup();
    for (let i = 0; i < LIMITS.signUp.max; i++)
      expect(await code(limits.signUp('3.3.3.3'))).toBe('OK');
    expect(await code(limits.signUp('3.3.3.3'))).toBe('TOO_MANY_TRIES');
    expect(await code(limits.signUp('4.4.4.4'))).toBe('OK');
  });

  it('falls back to memory when Redis is down', async () => {
    const { counter, limits } = setup();
    counter.down = true;
    for (let i = 0; i < LIMITS.signUp.max; i++)
      expect(await code(limits.signUp('3.3.3.3'))).toBe('OK');
    expect(await code(limits.signUp('3.3.3.3'))).toBe('TOO_MANY_TRIES');
  });
});

describe('LimitsService pages read', () => {
  it('allows 40 pages an hour per user', async () => {
    const { limits } = setup(false);
    for (let i = 0; i < LIMITS.pages.max; i++) expect(await code(limits.pageRead(7))).toBe('OK');
    expect(await code(limits.pageRead(7))).toBe('TOO_MANY_PAGES');
    expect(await code(limits.pageRead(8))).toBe('OK');
  });

  it('refuses with LIMITS_UNAVAILABLE when Redis is down', async () => {
    const { counter, limits } = setup();
    counter.down = true;
    expect(await code(limits.pageRead(7))).toBe('LIMITS_UNAVAILABLE');
  });
});
