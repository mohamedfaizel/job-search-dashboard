import { createHash } from 'node:crypto';
import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { AuthLimits } from '../../auth/attempt-limiter';
import { apiError } from '../api-error';
import type { Counter } from './counter';
import { CounterUnavailable } from './counter';

const MINUTE = 60_000;

/** The same numbers as before the move to Redis. Windows start at the first try. */
export const LIMITS = {
  /** One address, one email: 10 login tries in 15 minutes. */
  login: { max: 10, windowMs: 15 * MINUTE },
  /** One address, any emails: 50 tries in 15 minutes. */
  address: { max: 50, windowMs: 15 * MINUTE },
  /** One address: 3 new accounts an hour (a family can share one; a script can't farm keys). */
  signUp: { max: 3, windowMs: 60 * MINUTE },
  /** One user: 40 pages read an hour, so the reader can't fetch the web in bulk. */
  pages: { max: 40, windowMs: 60 * MINUTE },
} as const;

/** A counted login try. `memoryKey` is set when Redis was down and the fallback counted it. */
export interface LoginTry {
  key: string;
  memoryKey: string | null;
}

/** Keys never hold an email or an address: only a SHA-256 of them. */
const hashed = (text: string) => createHash('sha256').update(text).digest('hex');

/**
 * Login, sign-up and page-reading limits, shared by every API copy through Redis counters.
 * When Redis is down: logins fall back to this copy's own in-memory limits (still limited, per
 * copy); page reading is refused with LIMITS_UNAVAILABLE, because reading outside pages with no
 * limit is the riskier choice. Per-user permits and daily caps stay in Postgres.
 */
@Injectable()
export class LimitsService {
  /** Used only while Redis is down. */
  private readonly fallback: AuthLimits;

  constructor(
    private readonly counter: Counter,
    /** Off in tests, which sign up and log in many times from one address. */
    private readonly authOn: boolean = process.env['NODE_ENV'] !== 'test',
    now: () => number = Date.now,
  ) {
    this.fallback = new AuthLimits(authOn, now);
  }

  /** Counts a sign-up from `address`; throws TOO_MANY_TRIES past the limit. */
  async signUp(address: string): Promise<void> {
    if (!this.authOn) return;
    try {
      await this.check(`lim:signup:${hashed(address)}`, LIMITS.signUp);
    } catch (error) {
      if (!(error instanceof CounterUnavailable)) throw error;
      this.fallback.signUp(address);
    }
  }

  /**
   * Counts a login try (also the password check before deleting an account). Returns what to
   * pass to `loggedIn` when the password was right.
   */
  async logIn(address: string, email: string): Promise<LoginTry> {
    const key = `lim:login:${hashed(`${address}|${email.trim().toLowerCase()}`)}`;
    if (!this.authOn) return { key, memoryKey: null };
    try {
      await this.check(`lim:addr:${hashed(address)}`, LIMITS.address);
      await this.check(key, LIMITS.login);
      return { key, memoryKey: null };
    } catch (error) {
      if (!(error instanceof CounterUnavailable)) throw error;
      return { key, memoryKey: this.fallback.logIn(address, email) };
    }
  }

  /** A correct password clears the count for that email (the address count stays). */
  async loggedIn(login: LoginTry): Promise<void> {
    if (login.memoryKey !== null) this.fallback.loggedIn(login.memoryKey);
    try {
      await this.counter.clear(login.key);
    } catch (error) {
      if (!(error instanceof CounterUnavailable)) throw error;
    }
  }

  /** Counts one page read for `userId`: TOO_MANY_PAGES past the limit, LIMITS_UNAVAILABLE without Redis. */
  async pageRead(userId: number): Promise<void> {
    let count: number;
    try {
      ({ count } = await this.counter.hit(`lim:pages:${String(userId)}`, LIMITS.pages.windowMs));
    } catch (error) {
      if (!(error instanceof CounterUnavailable)) throw error;
      throw apiError(
        ServiceUnavailableException,
        'LIMITS_UNAVAILABLE',
        'Page reading is paused, try again in a minute.',
      );
    }
    if (count > LIMITS.pages.max) {
      throw apiError(BadRequestException, 'TOO_MANY_PAGES', 'Too many links this hour. Try later.');
    }
  }

  private async check(key: string, limit: { max: number; windowMs: number }): Promise<void> {
    const { count, ttlMs } = await this.counter.hit(key, limit.windowMs);
    if (count <= limit.max) return;
    const minutes = Math.max(1, Math.ceil(ttlMs / MINUTE));
    throw apiError(
      TooManyTries,
      'TOO_MANY_TRIES',
      `Too many tries. Wait ${String(minutes)} minutes and try again.`,
      { minutes },
    );
  }
}

/** HTTP 429 "Too Many Requests". */
class TooManyTries extends HttpException {
  constructor(body: object) {
    super(body, HttpStatus.TOO_MANY_REQUESTS);
  }
}
