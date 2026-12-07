import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Redis } from 'ioredis';
import type { Count, Counter } from './counter';
import { CounterUnavailable } from './counter';
import { KEY_PREFIX, redisUrl } from './redis-config';

/**
 * INCR, and PEXPIRE on the first hit, as one step: Redis runs a script without anything in
 * between, so a counter can never exist without its expiry, and 50 tries at once from 2 API
 * copies count to exactly 50. Returns [count, ms left].
 */
const HIT = `
local n = redis.call('INCR', KEYS[1])
if n == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
local ttl = redis.call('PTTL', KEYS[1])
if ttl < 0 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
  ttl = tonumber(ARGV[1])
end
return {n, ttl}
`;

/** Slow Redis fails fast: a login never waits more than this for its counter. */
const TIMEOUT_MS = 300;
/** How long a start waits for Redis before going on without it. */
const READY_WAIT_MS = 2_000;
/** Worker heartbeats (see beat()); old entries are dropped after a day. */
const BEATS_KEY = 'workers:beats';
const BEAT_KEEP_MS = 24 * 60 * 60 * 1000;
/** At most one "Redis is down" line per minute in the log. */
const LOG_EVERY_MS = 60_000;

type HitRedis = Redis & { limitHit(key: string, windowMs: number): Promise<[number, number]> };

/**
 * The Redis connection for limits only (login tries, sign-ups, pages read). Its own connection,
 * with a short timeout and no offline queue: when Redis is slow or down, a call fails at once
 * instead of waiting, and the caller uses its fallback. Holds counters only, never an email.
 */
@Injectable()
export class LimitsRedis implements Counter, OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Redis');
  private readonly redis: HitRedis;
  private lastLog = 0;

  constructor(url: string = redisUrl(), now: () => number = Date.now) {
    this.redis = new Redis(url, {
      keyPrefix: KEY_PREFIX,
      commandTimeout: TIMEOUT_MS,
      connectTimeout: 2_000,
      enableOfflineQueue: false,
      maxRetriesPerRequest: 0,
      // Keep trying to reconnect, at most every 5 seconds.
      retryStrategy: (times) => Math.min(times * 200, 5_000),
      scripts: { limitHit: { numberOfKeys: 1, lua: HIT } },
    }) as HitRedis;
    this.redis.on('error', (error: Error) => {
      if (now() - this.lastLog < LOG_EVERY_MS) return;
      this.lastLog = now();
      this.log.warn(`Redis not reachable (${error.message}); limits use their fallback`);
    });
  }

  /**
   * Waits for the first connection, up to 2 seconds, so the first logins after a start use
   * Redis. Never fails: without Redis the app still starts and the limits use their fallback.
   */
  async onModuleInit(): Promise<void> {
    if (this.redis.status === 'ready') return;
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([
      new Promise<void>((resolve) => {
        this.redis.once('ready', () => {
          resolve();
        });
      }),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, READY_WAIT_MS);
      }),
    ]);
    clearTimeout(timer);
  }

  async hit(key: string, windowMs: number): Promise<Count> {
    try {
      const [count, ttlMs] = await this.redis.limitHit(key, Math.max(1, Math.round(windowMs)));
      return { count, ttlMs };
    } catch (error) {
      throw new CounterUnavailable(error);
    }
  }

  async clear(key: string): Promise<void> {
    try {
      await this.redis.del(key);
    } catch (error) {
      throw new CounterUnavailable(error);
    }
  }

  /**
   * Worker heartbeat: one sorted-set entry per worker process, scored by the time of its last
   * beat. Holds process ids only (host:pid:random), never user data. Fails silently: a worker
   * without Redis simply shows as missing on Admin › Queues.
   */
  async beat(workerId: string, at: number): Promise<void> {
    try {
      await this.redis.zadd(BEATS_KEY, at, workerId);
      await this.redis.pexpire(BEATS_KEY, BEAT_KEEP_MS);
    } catch {
      // Shown as "no worker" on Admin; nothing else depends on it.
    }
  }

  /** Workers that beat after `since`, and the time of the newest beat. Null when Redis is down. */
  async beats(since: number): Promise<{ workers: number; lastAt: number | null } | null> {
    try {
      await this.redis.zremrangebyscore(BEATS_KEY, '-inf', `(${String(since - BEAT_KEEP_MS)}`);
      const workers = await this.redis.zcount(BEATS_KEY, since, '+inf');
      const newest = await this.redis.zrange(BEATS_KEY, -1, -1, 'WITHSCORES');
      return { workers, lastAt: newest[1] === undefined ? null : Number(newest[1]) };
    } catch {
      return null;
    }
  }

  /** For Admin › Overview: reachable, and how full its memory is (null without a maxmemory). */
  async health(): Promise<{ ok: boolean; memoryPercent: number | null }> {
    try {
      const info = await this.redis.info('memory');
      const used = Number(/used_memory:(\d+)/.exec(info)?.[1] ?? 0);
      const max = Number(/maxmemory:(\d+)/.exec(info)?.[1] ?? 0);
      return { ok: true, memoryPercent: max > 0 ? Math.round((used / max) * 100) : null };
    } catch {
      return { ok: false, memoryPercent: null };
    }
  }

  onModuleDestroy(): void {
    this.redis.disconnect();
  }
}
