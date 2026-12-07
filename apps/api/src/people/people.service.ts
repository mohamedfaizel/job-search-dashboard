import { ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { apiError } from '../common/api-error';
import type { PeopleRollout } from '../generated/prisma/client';
import { Prisma } from '../generated/prisma/client';
import { CronLockService } from '../prisma/cron-lock.service';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { SENT_STATES } from './outreach/outreach-rules';
import type { RolloutKind } from './people-access';
import { canUsePeople, effectiveRollout } from './people-access';
import { ACTIVE_APPLICATION, retentionCutoff } from './retention';
import { SiteCache } from './site-cache.service';
import { UsageService } from './usage.service';

/** How many expired contacts one sweep deletes per round, so one delete never grows huge. */
const SWEEP_BATCH = 500;

/**
 * People Intelligence: who may use it, and the daily clean-up that keeps contacts only as long
 * as the approved retention rules allow. Finding people comes in later steps.
 */
@Injectable()
export class PeopleService {
  private readonly logger = new Logger(PeopleService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly locks: CronLockService,
    private readonly siteCache: SiteCache,
    private readonly usage: UsageService,
  ) {}

  /** The rollout that applies now: a locked step saved earlier counts as the step below it. */
  private rollout(
    kind: RolloutKind,
    setting: {
      peopleRollout: PeopleRollout;
      outreachRollout: PeopleRollout;
      gmailSendRollout: PeopleRollout;
    },
  ): PeopleRollout {
    const saved = {
      people: setting.peopleRollout,
      outreach: setting.outreachRollout,
      gmail: setting.gmailSendRollout,
    }[kind];
    return effectiveRollout(kind, saved, this.settings.peopleUnlocked);
  }

  /** True when this account may use People Intelligence under the current rollout. */
  async enabledFor(userId: number): Promise<boolean> {
    return this.allowedFor(userId, ['people']);
  }

  /**
   * Every People query and mutation calls this first: the flag is checked on the server. The
   * privacy actions (summary, delete, block, delete all, unblock) are the exception: switching
   * People off must never stop you from seeing or erasing what is kept about others.
   */
  async assertEnabled(userId: number): Promise<void> {
    if (!(await this.enabledFor(userId))) {
      throw apiError(
        ForbiddenException,
        'PEOPLE_DISABLED',
        'People Intelligence is not on for you',
      );
    }
  }

  /**
   * True when this account may use Outreach (saved messages, follow-ups): People must be on for
   * them, and the separate Outreach switch must include them too (D1).
   */
  async outreachEnabledFor(userId: number): Promise<boolean> {
    return this.allowedFor(userId, ['people', 'outreach']);
  }

  /**
   * Gmail sending (G1): People, Outreach and the Gmail send switch must all be on for you. The
   * switch starts Off, so nobody can send until an admin turns it on.
   */
  async gmailSendEnabledFor(userId: number): Promise<boolean> {
    return this.allowedFor(userId, ['people', 'outreach', 'gmail']);
  }

  private async allowedFor(userId: number, kinds: RolloutKind[]): Promise<boolean> {
    const [setting, user] = await Promise.all([
      this.settings.get(),
      this.prisma.user.findUnique({
        where: { id: userId },
        select: { role: true, peopleAllowed: true },
      }),
    ]);
    if (!user) return false;
    return kinds.every((kind) =>
      canUsePeople(this.rollout(kind, setting), user.role, user.peopleAllowed),
    );
  }

  async assertOutreachEnabled(userId: number): Promise<void> {
    await this.assertEnabled(userId);
    if (!(await this.outreachEnabledFor(userId))) {
      throw apiError(ForbiddenException, 'OUTREACH_DISABLED', 'Outreach is not on for you');
    }
  }

  /** Once a day, in one process only. */
  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async dailySweep(): Promise<void> {
    await this.locks.runExclusive('people-retention', async () => {
      const removed = await this.sweepExpired(new Date());
      if (removed > 0) this.logger.log(`Deleted ${removed} contacts past their retention period`);
    });
  }

  /**
   * Deletes contacts whose last activity is older than 90 days, unless one of these holds them
   * (the people-discovery retention rules):
   * - an application of their own user on one of their jobs is active, or ended less than 90
   *   days ago (the clock starts when it ends);
   * - their email address wrote to their user in the last 90 days (a reply seen by Gmail
   *   import, M1): a replied conversation is kept 90 days after the last reply;
   * - a message to them has a follow-up reminder still to come, or they replied (you said so)
   *   in the last 90 days.
   * Their proof, email checks and job links go with them (cascade). Old search records go too.
   * Safe to run twice: it only deletes what is past the cutoff. One grouped query per batch of
   * 500 decides which are held (L9). "Do not contact" entries stay until the user removes them.
   */
  async sweepExpired(now: Date): Promise<number> {
    const cutoff = retentionCutoff(now);
    let removed = 0;
    let afterId = 0;
    for (;;) {
      const rows = await this.prisma.contact.findMany({
        where: { id: { gt: afterId }, lastActivityAt: { lt: cutoff } },
        select: { id: true },
        orderBy: { id: 'asc' },
        take: SWEEP_BATCH,
      });
      if (rows.length === 0) break;
      afterId = rows.at(-1)?.id ?? afterId;
      const held = await this.held(
        rows.map((row) => row.id),
        cutoff,
        now,
      );
      const ids = rows.map((row) => row.id).filter((id) => !held.has(id));
      if (ids.length > 0) {
        // The cutoff again: a contact touched since it was read is kept.
        const { count } = await this.prisma.contact.deleteMany({
          where: { id: { in: ids }, lastActivityAt: { lt: cutoff } },
        });
        removed += count;
      }
      if (rows.length < SWEEP_BATCH) break;
    }
    await this.prisma.peopleSearch.deleteMany({ where: { updatedAt: { lt: cutoff } } });
    // Shared copies of public company pages (7 days) and old usage counts go too.
    await this.siteCache.deleteOld(now);
    await this.usage.deleteOld(now);
    return removed;
  }

  /**
   * Of these contacts, the ones an application or a recent reply still holds. Only the contact's
   * OWN user counts: another user's application or mail never keeps your contacts.
   */
  private async held(ids: number[], cutoff: Date, now: Date): Promise<Set<number>> {
    const active = Prisma.join(ACTIVE_APPLICATION.map((status) => Prisma.sql`${status}`));
    const waiting = Prisma.join(SENT_STATES.map((status) => Prisma.sql`${status}`));
    // Prisma keeps DateTime as UTC without a zone; the ISO text cast the same way matches it.
    const since = Prisma.sql`CAST(${cutoff.toISOString()} AS timestamp(3))`;
    const today = Prisma.sql`CAST(${now.toISOString()} AS timestamp(3))`;
    const rows = await this.prisma.$queryRaw<{ id: number }[]>`
      SELECT c."id" FROM "Contact" c
      WHERE c."id" IN (${Prisma.join(ids)})
        AND (
          EXISTS (
            SELECT 1 FROM "ContactJob" cj
            JOIN "Application" a ON a."jobId" = cj."jobId" AND a."userId" = c."userId"
            WHERE cj."contactId" = c."id"
              AND (
                a."status"::text IN (${active})
                OR (a."status"::text <> 'NONE' AND a."statusChangedAt" >= ${since})
              )
          )
          OR (
            c."email" IS NOT NULL AND EXISTS (
              SELECT 1 FROM "MailSuggestion" m
              WHERE m."userId" = c."userId"
                AND m."receivedAt" >= ${since}
                AND strpos(lower(m."fromAddress"), c."email") > 0
            )
          )
          OR EXISTS (
            SELECT 1 FROM "OutreachThread" t
            WHERE t."contactId" = c."id" AND t."userId" = c."userId"
              AND (
                (t."status"::text IN (${waiting}) AND t."followUpAt" >= ${today})
                OR t."repliedAt" >= ${since}
              )
          )
        )`;
    return new Set(rows.map((row) => row.id));
  }
}
