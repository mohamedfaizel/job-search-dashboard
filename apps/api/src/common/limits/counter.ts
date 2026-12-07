/** One counted try: how many in this window so far (this one included), and when it ends. */
export interface Count {
  count: number;
  ttlMs: number;
}

/** A shared counter with an expiry. Redis in the app; a fake in unit tests. */
export interface Counter {
  /** Counts one try under `key`; the window starts with the first try and lasts `windowMs`. */
  hit(key: string, windowMs: number): Promise<Count>;
  /** Forgets `key` (a correct login clears its count). */
  clear(key: string): Promise<void>;
}

/** Thrown when Redis can't be reached in time. Each limit decides what that means. */
export class CounterUnavailable extends Error {
  constructor(cause: unknown) {
    super('Limit counters are not reachable', { cause });
  }
}
