import { createHash } from 'node:crypto';
import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { splitAdzunaKey } from '../adzuna/adzuna';
import { apiError } from '../common/api-error';
import type { AiProvider } from '../generated/prisma/enums';
import { decryptToken, encryptToken } from '../gmail/token-crypto';
import { PrismaService } from '../prisma/prisma.service';
import type { AiChoice, AiChoices } from './ai-backup';
import { AI_PROVIDERS, providerOfKind } from './ai-providers';
import type { ApiKeyKind, ApiKeyModel } from './api-keys.model';

const SELECT = {
  kind: true,
  last4: true,
  model: true,
  credits: true,
  requestsLeft: true,
  updatedAt: true,
  monthlyLimit: true,
  used: true,
  usedMonth: true,
  blockedMonth: true,
  paused: true,
} as const;

/** JSearch's starter plan: 200 requests a month. Used until the user types their own limit. */
export const JSEARCH_DEFAULT_LIMIT = 200;
/** The "almost used up" note goes out at this share of the limit. */
export const JSEARCH_WARN_AT = 0.9;

/** The calendar month a JSearch request counts towards, e.g. "2026-11" (UTC). */
export const monthOf = (date: Date) => date.toISOString().slice(0, 7);

type KeyRow = {
  kind: ApiKeyKind;
  last4: string;
  model: string | null;
  credits: number | null;
  requestsLeft: number | null;
  updatedAt: Date;
  monthlyLimit: number | null;
  used: number;
  usedMonth: string | null;
  blockedMonth: string | null;
  paused: boolean;
};

/** JSearch's count for this month, the limit, and whether new requests must wait. */
export interface JSearchUsage {
  used: number;
  limit: number;
  limitReached: boolean;
}

export function usageOf(
  row: Pick<KeyRow, 'monthlyLimit' | 'used' | 'usedMonth' | 'blockedMonth'>,
  now = new Date(),
): JSearchUsage {
  const month = monthOf(now);
  const used = row.usedMonth === month ? row.used : 0;
  const limit = row.monthlyLimit ?? JSEARCH_DEFAULT_LIMIT;
  return { used, limit, limitReached: row.blockedMonth === month || used >= limit };
}

function toModel(row: KeyRow, now = new Date()): ApiKeyModel {
  const base = {
    kind: row.kind,
    last4: row.last4,
    model: row.model,
    credits: row.credits,
    requestsLeft: row.requestsLeft,
    paused: row.paused,
    updatedAt: row.updatedAt,
  };
  if (row.kind !== 'JSEARCH') {
    return { ...base, monthlyLimit: null, usedThisMonth: null, limitReached: false };
  }
  const usage = usageOf(row, now);
  return {
    ...base,
    monthlyLimit: usage.limit,
    usedThisMonth: usage.used,
    limitReached: usage.limitReached,
  };
}

/**
 * Before Settings existed, the server had one JobHunter token and one Claude key in .env. The
 * first account (the admin) gets each copied into their own Settings the first time they need
 * it; after that .env is not read again and the lines can be deleted.
 */
const ENV_KEYS: Partial<Record<ApiKeyKind, string>> = {
  JOBHUNTER: 'JOBHUNTER_API_TOKEN',
  ANTHROPIC: 'ANTHROPIC_API_KEY',
};

/**
 * Each user's own keys for paid services (JobHunter, Claude, OpenAI). The key itself is stored
 * encrypted (AES-256-GCM, the same lock as Gmail tokens) and only ever leaves this service to
 * call that service from the server. The screens only see the last 4 characters.
 */
/** The key kinds that belong to an AI, not a job board. */
const AI_KINDS: ReadonlySet<ApiKeyKind> = new Set(Object.values(AI_PROVIDERS).map((p) => p.kind));

@Injectable()
export class ApiKeysService {
  private readonly logger = new Logger(ApiKeysService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  private get key(): Buffer {
    return settingsCipherKey(this.config);
  }

  async list(userId: number): Promise<ApiKeyModel[]> {
    await this.adoptEnvKeys(userId);
    const rows = await this.prisma.apiKey.findMany({
      where: { userId },
      orderBy: { kind: 'asc' },
      select: SELECT,
    });
    return rows.map((row) => toModel(row));
  }

  async save(
    userId: number,
    kind: ApiKeyKind,
    value: string,
    model: string | null = null,
  ): Promise<ApiKeyModel> {
    const plain = value.trim();
    if (plain.length < 8 || /\s/.test(plain) || (kind === 'ADZUNA' && !splitAdzunaKey(plain))) {
      throw apiError(BadRequestException, 'API_KEY_INVALID', 'That does not look like a key.');
    }
    const saved = await this.store(userId, kind, plain, model);
    // Your own token wins: a key lent from the Key pool goes back, and a request waiting is over.
    if (kind === 'JOBHUNTER') await this.leavePool(userId);
    if (AI_KINDS.has(kind)) {
      await this.forgetMatcherFailure(userId);
      await this.followFirstAiKey(userId, kind);
    }
    return saved;
  }

  /**
   * New accounts start on Gemini. When you save a key for another AI and have no key for the one
   * chosen yet, that AI becomes yours, so the key you just saved is the one the app uses.
   */
  private async followFirstAiKey(userId: number, kind: ApiKeyKind): Promise<void> {
    const provider = providerOfKind(kind);
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { aiProvider: true },
    });
    if (!provider || !user || user.aiProvider === provider) return;
    const chosen = AI_PROVIDERS[user.aiProvider].kind;
    const hasChosen = await this.prisma.apiKey.count({ where: { userId, kind: chosen } });
    if (hasChosen === 0) {
      await this.prisma.user.update({ where: { id: userId }, data: { aiProvider: provider } });
    }
  }

  /**
   * A new AI key or another AI may fix why your resume couldn't be sent to Resume-Matcher, so
   * its old error ("add your key first") would only mislead. The copy then asks you to send it
   * again instead.
   */
  async forgetMatcherFailure(userId: number): Promise<void> {
    await this.prisma.matcherResume.updateMany({
      where: { userId, status: 'FAILED' },
      data: { error: null },
    });
  }

  /** Gives back a lent pool key and cancels a waiting request. True when a key went back. */
  async leavePool(userId: number): Promise<boolean> {
    const now = new Date();
    const [returned] = await this.prisma.$transaction([
      this.prisma.poolKey.updateMany({
        where: { userId },
        data: { userId: null, assignedAt: null, used: 0 },
      }),
      this.prisma.keyRequest.updateMany({
        where: { userId, status: 'PENDING' },
        data: { status: 'CANCELED', decidedAt: now },
      }),
    ]);
    return returned.count > 0;
  }

  /**
   * The JobHunter token an import uses: your own first, else the one lent to you from the Key
   * pool (then `poolKeyId` says which, so its credits count towards your limit).
   */
  async jobHunterToken(
    userId: number,
  ): Promise<{ token: string; poolKeyId: number | null } | null> {
    const own = await this.secret(userId, 'JOBHUNTER');
    if (own) return { token: own, poolKeyId: null };
    const lent = await this.prisma.poolKey.findUnique({
      where: { userId },
      select: { id: true, secret: true },
    });
    if (!lent) return null;
    try {
      return { token: decryptToken(lent.secret, this.key), poolKeyId: lent.id };
    } catch {
      this.logger.warn(`Pool key ${lent.id} can no longer be read (SETTINGS_KEY changed?)`);
      return null;
    }
  }

  private store(
    userId: number,
    kind: ApiKeyKind,
    plain: string,
    model: string | null = null,
  ): Promise<ApiKeyModel> {
    const data = {
      secret: encryptToken(plain, this.key),
      last4: plain.slice(-4),
      model: model?.trim() || null,
      credits: null,
      requestsLeft: null,
    };
    return this.prisma.apiKey
      .upsert({
        where: { userId_kind: { userId, kind } },
        create: { userId, kind, ...data },
        // A new key starts with a clean "used up" mark; the month's count stays (same plan).
        update: { ...data, blockedMonth: null },
        select: SELECT,
      })
      .then((row) => toModel(row));
  }

  async remove(userId: number, kind: ApiKeyKind): Promise<boolean> {
    const { count } = await this.prisma.apiKey.deleteMany({ where: { userId, kind } });
    return count > 0;
  }

  /** The key in plain text, for a call from the server. Null when this user has none. */
  async secret(userId: number, kind: ApiKeyKind): Promise<string | null> {
    await this.adoptEnvKeys(userId);
    const row = await this.prisma.apiKey.findUnique({
      where: { userId_kind: { userId, kind } },
      select: { secret: true },
    });
    if (!row) return null;
    try {
      return decryptToken(row.secret, this.key);
    } catch {
      // SETTINGS_KEY or JWT_SECRET changed since it was saved: the user has to paste it again.
      this.logger.warn(`A saved ${kind} key of user ${userId} can no longer be read`);
      return null;
    }
  }

  /** An AI key with its model, for a call from the server. Null when this user has none. */
  async aiKey(
    userId: number,
    kind: ApiKeyKind,
  ): Promise<{ key: string; model: string | null } | null> {
    const key = await this.secret(userId, kind);
    if (!key) return null;
    const row = await this.prisma.apiKey.findUnique({
      where: { userId_kind: { userId, kind } },
      select: { model: true },
    });
    return { key, model: row?.model ?? null };
  }

  /**
   * Your main AI with its key and model, and your backup AI when you turned it on and saved its
   * key. Null when the main AI has no key. A backup that is the main AI itself is left out.
   */
  async aiChoices(userId: number): Promise<AiChoices | null> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { aiProvider: true, aiBackup: true },
    });
    const main = await this.aiChoice(userId, user.aiProvider);
    if (!main) return null;
    const backup =
      user.aiBackup && user.aiBackup !== user.aiProvider
        ? await this.aiChoice(userId, user.aiBackup)
        : null;
    return { main, backup };
  }

  private async aiChoice(userId: number, provider: AiProvider): Promise<AiChoice | null> {
    const { kind, defaultModel } = AI_PROVIDERS[provider];
    const saved = await this.aiKey(userId, kind);
    return saved ? { provider, key: saved.key, model: saved.model ?? defaultModel } : null;
  }

  /** Changes the AI model used with a saved key; null goes back to the default model. */
  async setModel(userId: number, kind: ApiKeyKind, model: string | null): Promise<ApiKeyModel> {
    const row = await this.prisma.apiKey.findUnique({ where: { userId_kind: { userId, kind } } });
    if (!row) throw apiError(NotFoundException, 'API_KEY_NOT_FOUND', 'Save the key first.');
    const updated = await this.prisma.apiKey.update({
      where: { userId_kind: { userId, kind } },
      data: { model: model?.trim() || null },
      select: SELECT,
    });
    return toModel(updated);
  }

  /** Switches a job board's key off on My Jobs ("Find jobs" skips it) or on again. */
  async setPaused(userId: number, kind: ApiKeyKind, paused: boolean): Promise<ApiKeyModel> {
    const row = await this.prisma.apiKey.findUnique({ where: { userId_kind: { userId, kind } } });
    if (!row) throw apiError(NotFoundException, 'API_KEY_NOT_FOUND', 'Save the key first.');
    const updated = await this.prisma.apiKey.update({
      where: { userId_kind: { userId, kind } },
      data: { paused },
      select: SELECT,
    });
    return toModel(updated);
  }

  /** JSearch: the requests a month your plan allows. Null goes back to the starter plan's 200. */
  async setMonthlyLimit(
    userId: number,
    kind: ApiKeyKind,
    limit: number | null,
  ): Promise<ApiKeyModel> {
    const row = await this.prisma.apiKey.findUnique({ where: { userId_kind: { userId, kind } } });
    if (!row) throw apiError(NotFoundException, 'API_KEY_NOT_FOUND', 'Save the key first.');
    const updated = await this.prisma.apiKey.update({
      where: { userId_kind: { userId, kind } },
      // A bigger plan may lift a "used up" mark from this month.
      data: { monthlyLimit: limit, blockedMonth: null },
      select: SELECT,
    });
    return toModel(updated);
  }

  /** JSearch: this month's count and limit. Null when you have no JSearch key. */
  async jsearchUsage(userId: number, now = new Date()): Promise<JSearchUsage | null> {
    const row = await this.prisma.apiKey.findUnique({
      where: { userId_kind: { userId, kind: 'JSEARCH' } },
      select: SELECT,
    });
    return row ? usageOf(row, now) : null;
  }

  /**
   * Counts one JSearch request towards this month (a new month starts again at 1). Returns the
   * new count, and `warn` the first time this month it reaches 90% of the limit.
   */
  async countJSearch(
    userId: number,
    now = new Date(),
  ): Promise<(JSearchUsage & { warn: boolean }) | null> {
    const month = monthOf(now);
    const row = await this.prisma.apiKey.findUnique({
      where: { userId_kind: { userId, kind: 'JSEARCH' } },
      select: { ...SELECT, warnedMonth: true },
    });
    if (!row) return null;
    const used = (row.usedMonth === month ? row.used : 0) + 1;
    const limit = row.monthlyLimit ?? JSEARCH_DEFAULT_LIMIT;
    const warn = used >= Math.ceil(limit * JSEARCH_WARN_AT) && row.warnedMonth !== month;
    await this.prisma.apiKey.update({
      where: { userId_kind: { userId, kind: 'JSEARCH' } },
      data: { used, usedMonth: month, ...(warn ? { warnedMonth: month } : {}) },
    });
    return { used, limit, limitReached: row.blockedMonth === month || used >= limit, warn };
  }

  /** JSearch said the plan is used up: no more requests this month. True the first time. */
  async blockJSearch(userId: number, now = new Date()): Promise<boolean> {
    const month = monthOf(now);
    const { count } = await this.prisma.apiKey.updateMany({
      where: {
        userId,
        kind: 'JSEARCH',
        OR: [{ blockedMonth: null }, { blockedMonth: { not: month } }],
      },
      data: { blockedMonth: month },
    });
    return count > 0;
  }

  /** Remembers JobHunter's "credits left", so Settings can show it without a paid call. */
  async noteCredits(userId: number, kind: ApiKeyKind, credits: number | null): Promise<void> {
    if (credits === null) return;
    await this.prisma.apiKey.updateMany({ where: { userId, kind }, data: { credits } });
  }

  /** Remembers what is left of The Jobs API plan this month, so Settings can show it. */
  async noteTheJobsApi(
    userId: number,
    usage: { jobsLeft: number | null; requestsLeft: number | null },
  ): Promise<void> {
    const data = {
      ...(usage.jobsLeft === null ? {} : { credits: usage.jobsLeft }),
      ...(usage.requestsLeft === null ? {} : { requestsLeft: usage.requestsLeft }),
    };
    if (Object.keys(data).length === 0) return;
    await this.prisma.apiKey.updateMany({ where: { userId, kind: 'THEJOBSAPI' }, data });
  }

  /** Copies each old .env key into the first account's Settings, once. */
  private async adoptEnvKeys(userId: number): Promise<void> {
    const present = (Object.entries(ENV_KEYS) as [ApiKeyKind, string][]).filter(([, name]) =>
      this.config.get<string>(name)?.trim(),
    );
    if (present.length === 0) return;
    // ADMIN sorts before USER: the first admin, or the first account when there is none.
    const first = await this.prisma.user.findFirst({
      orderBy: [{ role: 'asc' }, { id: 'asc' }],
      select: { id: true, adoptedEnvKeys: true },
    });
    if (first?.id !== userId) return;
    const pending = present.filter(([kind]) => !first.adoptedEnvKeys.includes(kind));
    if (pending.length === 0) return;
    for (const [kind, name] of pending) {
      const exists = await this.prisma.apiKey.findUnique({
        where: { userId_kind: { userId, kind } },
        select: { kind: true },
      });
      if (!exists) {
        await this.store(
          userId,
          kind,
          this.config.get<string>(name)?.trim() ?? '',
          envModel(this.config, kind),
        );
      }
      this.logger.log(`Copied ${name} from .env into the Settings of user ${userId}`);
    }
    // Only once: a key you delete later stays deleted, even while .env still has it.
    await this.prisma.user.update({
      where: { id: userId },
      data: { adoptedEnvKeys: { push: pending.map(([kind]) => kind) } },
    });
  }
}

/** SETTINGS_KEY scrambles stored keys; without it, the login secret does. */
export function settingsCipherKey(config: ConfigService): Buffer {
  const secret =
    config.get<string>('SETTINGS_KEY') ||
    config.get<string>('JWT_SECRET') ||
    'dev-only-secret-change-me';
  return createHash('sha256').update(`api-key:${secret}`).digest();
}

/** The Claude model Resume-Matcher used from .env (RM_LLM_MODEL), copied with the key. */
function envModel(config: ConfigService, kind: ApiKeyKind): string | null {
  if (kind !== 'ANTHROPIC') return null;
  const provider = config.get<string>('RM_LLM_PROVIDER')?.trim() || 'anthropic';
  return provider === 'anthropic' ? config.get<string>('RM_LLM_MODEL')?.trim() || null : null;
}
