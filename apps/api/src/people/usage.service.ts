import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';

/** The People actions that have a limit, and how long each window lasts. */
export type UsageKind = 'AI_IMPROVE' | 'SEARCH' | 'OUTREACH_WRITE' | 'PROVIDER' | 'WEB_SEARCH';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/**
 * Defaults; PEOPLE_AI_DAILY_LIMIT, PEOPLE_SEARCHES_PER_HOUR, OUTREACH_WRITES_PER_HOUR and
 * PEOPLE_PROVIDER_DAILY_LIMIT change them. PROVIDER counts paid people searches (Hunter) made
 * with your own key, so a busy day can't use up your credits. WEB_SEARCH counts "Find
 * automatically" (Brave, your own key; PEOPLE_WEB_SEARCH_DAILY_LIMIT). Outreach writes are starting, saving, regenerating and status or reminder changes.
 */
const LIMITS: Record<UsageKind, { env: string; fallback: number; windowMs: number }> = {
  AI_IMPROVE: { env: 'PEOPLE_AI_DAILY_LIMIT', fallback: 20, windowMs: DAY_MS },
  SEARCH: { env: 'PEOPLE_SEARCHES_PER_HOUR', fallback: 10, windowMs: HOUR_MS },
  OUTREACH_WRITE: { env: 'OUTREACH_WRITES_PER_HOUR', fallback: 120, windowMs: HOUR_MS },
  PROVIDER: { env: 'PEOPLE_PROVIDER_DAILY_LIMIT', fallback: 20, windowMs: DAY_MS },
  WEB_SEARCH: { env: 'PEOPLE_WEB_SEARCH_DAILY_LIMIT', fallback: 10, windowMs: DAY_MS },
};

/** Start of the window `now` is in: midnight UTC for a day, the full hour for an hour. */
export function windowStart(now: Date, windowMs: number): Date {
  return new Date(Math.floor(now.getTime() / windowMs) * windowMs);
}

/** A limit from the environment: a whole number 0 or more, else the default. */
export function limitFrom(raw: unknown, fallback: number): number {
  const value = Number(raw);
  return raw !== undefined && raw !== '' && Number.isInteger(value) && value >= 0
    ? value
    : fallback;
}

/**
 * Counts limited People actions per user in the database (PeopleUsage), never in memory, so
 * every API process and every restart sees the same count. Taking one is a single SQL
 * statement: the row is locked while it is raised, so two requests at the same moment can never
 * both take the last one.
 */
@Injectable()
export class UsageService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  limit(kind: UsageKind): number {
    const { env, fallback } = LIMITS[kind];
    return limitFrom(this.config.get<string>(env), fallback);
  }

  /**
   * Takes one use. Returns how many are left in this window after it, or null when the limit
   * was already reached (nothing is counted then).
   */
  async take(userId: number, kind: UsageKind, now = new Date()): Promise<number | null> {
    const limit = this.limit(kind);
    if (limit <= 0) return null;
    const window = windowStart(now, LIMITS[kind].windowMs);
    // Prisma keeps DateTime as UTC without a zone; the ISO text cast the same way matches it.
    const rows = await this.prisma.$queryRaw<{ count: number }[]>`
      INSERT INTO "PeopleUsage" ("userId", "kind", "window", "count")
      VALUES (${userId}, ${kind}, CAST(${window.toISOString()} AS timestamp(3)), 1)
      ON CONFLICT ("userId", "kind", "window")
      DO UPDATE SET "count" = "PeopleUsage"."count" + 1
      WHERE "PeopleUsage"."count" < ${limit}
      RETURNING "count"`;
    const count = rows[0]?.count;
    return count === undefined ? null : limit - count;
  }

  /** How many are left in this window, without taking one. */
  async left(userId: number, kind: UsageKind, now = new Date()): Promise<number> {
    const limit = this.limit(kind);
    const window = windowStart(now, LIMITS[kind].windowMs);
    const row = await this.prisma.peopleUsage.findUnique({
      where: { userId_kind_window: { userId, kind, window } },
      select: { count: true },
    });
    return Math.max(0, limit - (row?.count ?? 0));
  }

  /** Old windows are of no use: the daily clean-up deletes them. */
  async deleteOld(now: Date): Promise<void> {
    await this.prisma.peopleUsage.deleteMany({
      where: { window: { lt: new Date(now.getTime() - 2 * DAY_MS) } },
    });
  }
}
