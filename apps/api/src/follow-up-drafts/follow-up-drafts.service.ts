import type { OnModuleInit } from '@nestjs/common';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { completeWithBackup } from '../api-keys/ai-backup';
import { ApiKeysService } from '../api-keys/api-keys.service';
import { getErrorMessage } from '../common/errors';
import { ApplicationStatus } from '../generated/prisma/enums';
import { AccessRevokedError, GmailClient } from '../gmail/gmail.client';
import { decryptToken, tokenKey } from '../gmail/token-crypto';
import { isFollowUpDue } from '../jobs/follow-up';
import type { NotificationData } from '../notifications/notifications.service';
import { NotificationsService } from '../notifications/notifications.service';
import { buildMime } from '../people/outreach/mime';
import { CronLockService } from '../prisma/cron-lock.service';
import { PrismaService } from '../prisma/prisma.service';
import { SchedulesService } from '../queue/schedules.service';
import type { DraftFacts, DraftText } from './draft-text';
import { cleanAiBody, draftPrompt, draftSubject, templateDraft } from './draft-text';

/** Bell: follow-up drafts are waiting in your Gmail Drafts. */
export const FOLLOW_UP_DRAFTS = 'FOLLOW_UP_DRAFTS';
/** The daily run's per-user job with BullMQ. */
export const FOLLOW_UP_DRAFTS_FAN_OUT = 'fan-out:follow-up-drafts';
/** The most drafts one run writes for one user; the rest come the next day. */
const MAX_PER_RUN = 10;

const dayOf = (date: Date) => date.toISOString().slice(0, 10);

/**
 * Follow-up drafts: when a job shows "Follow up?" (7 days in Applied with no news), the app
 * writes a short polite email and saves it in your Gmail Drafts. It never sends anything: you
 * add the address and press Send in Gmail. Only for addresses where you pressed "Allow drafts".
 * Each job gets one draft at most, also when this runs twice (see followUpDraftAt).
 */
@Injectable()
export class FollowUpDraftsService implements OnModuleInit {
  private readonly logger = new Logger(FollowUpDraftsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly locks: CronLockService,
    private readonly client: GmailClient,
    private readonly keys: ApiKeysService,
    private readonly bell: NotificationsService,
    private readonly config: ConfigService,
    private readonly schedules: SchedulesService,
  ) {}

  /** With BullMQ the daily run is one small job per user. */
  onModuleInit(): void {
    this.schedules.fanOut({
      cron: `${FollowUpDraftsService.name}.${this.daily.name}`,
      kind: FOLLOW_UP_DRAFTS_FAN_OUT,
      users: () => this.users(),
      run: async (userId) => {
        await this.draftUser(userId, new Date());
      },
    });
  }

  /** Every morning at 09:00, in one process only. SCHEDULER_ENABLED=false stops it. */
  @Cron('0 9 * * *')
  async daily(): Promise<void> {
    if (process.env['SCHEDULER_ENABLED'] === 'false') return;
    await this.locks.runExclusive('follow-up-drafts', async () => {
      let made = 0;
      for (const userId of await this.users()) {
        try {
          made += await this.draftUser(userId, new Date());
        } catch (error) {
          this.logger.warn(`Follow-up drafts for user ${userId} failed: ${getErrorMessage(error)}`);
        }
      }
      if (made > 0) this.logger.log(`Follow-up drafts: ${made} written`);
    });
  }

  /** Users who allowed drafts in at least one address. */
  async users(): Promise<number[]> {
    if (!this.client.configured) return [];
    const rows = await this.prisma.gmailAccount.findMany({
      where: { draftToken: { not: null } },
      distinct: ['userId'],
      select: { userId: true },
      orderBy: { userId: 'asc' },
    });
    return rows.map((row) => row.userId);
  }

  /** Writes the drafts one user is due. Returns how many it saved in Gmail. */
  async draftUser(userId: number, now: Date): Promise<number> {
    const account = await this.prisma.gmailAccount.findFirst({
      where: { userId, draftToken: { not: null } },
      orderBy: { draftGrantedAt: 'asc' },
      select: { id: true, email: true, draftToken: true },
    });
    if (!account?.draftToken) return 0;
    const apps = await this.prisma.application.findMany({
      where: { userId, status: ApplicationStatus.APPLIED, followUpDraftAt: null },
      orderBy: { statusChangedAt: 'asc' },
      select: {
        jobId: true,
        status: true,
        statusChangedAt: true,
        followedUpAt: true,
        job: { select: { title: true, language: true, company: { select: { name: true } } } },
      },
    });
    const due = apps.filter((app) => isFollowUpDue(app, now)).slice(0, MAX_PER_RUN);
    if (due.length === 0) return 0;

    let access: string;
    try {
      access = await this.client.accessToken(
        decryptToken(account.draftToken, tokenKey(this.config)),
      );
    } catch (error) {
      if (!(error instanceof AccessRevokedError)) throw error;
      // You took the access back at Google: forget it, like "Stop drafts" would.
      await this.prisma.gmailAccount.update({
        where: { id: account.id },
        data: { draftToken: null, draftGrantedAt: null },
      });
      return 0;
    }
    const name = await this.nameOf(userId);
    const drafted: typeof due = [];
    for (const app of due) {
      // Claim the job first: a second run (or a retry) skips it, so it never gets two drafts.
      const { count } = await this.prisma.application.updateMany({
        where: { userId, jobId: app.jobId, followUpDraftAt: null },
        data: { followUpDraftAt: now },
      });
      if (count === 0) continue;
      const facts: DraftFacts = {
        title: app.job.title,
        company: app.job.company.name,
        language: app.job.language,
        appliedAt: app.statusChangedAt,
        name,
      };
      const text = await this.write(userId, facts);
      let draftId: string;
      try {
        draftId = await this.client.createDraft(
          access,
          buildMime(
            { from: account.email, to: '', subject: text.subject, body: text.body, sourceLine: '' },
            `<jsh.followup.${userId}.${app.jobId}@${account.email.split('@')[1] ?? 'localhost'}>`,
            now,
          ),
        );
      } catch (error) {
        // Not saved in Gmail: give the job back, so the next try can write it.
        await this.prisma.application.updateMany({
          where: { userId, jobId: app.jobId },
          data: { followUpDraftAt: null },
        });
        throw error;
      }
      await this.prisma.application.updateMany({
        where: { userId, jobId: app.jobId },
        data: { followUpDraftId: draftId },
      });
      drafted.push(app);
    }
    if (drafted.length === 0) return 0;
    const data: NotificationData = {
      // The address the drafts are in, so the bell can open its Drafts.
      searchName: account.email,
      count: drafted.length,
      fitMin: 0,
      jobs: drafted.map((app) => ({
        id: app.jobId,
        title: app.job.title,
        company: app.job.company.name,
        fit: 0,
      })),
    };
    await this.bell.push(
      userId,
      FOLLOW_UP_DRAFTS,
      data,
      `follow-up-drafts:${userId}:${dayOf(now)}`,
    );
    return drafted.length;
  }

  /** With your AI key when you have one; the free fixed text otherwise, or when the AI fails. */
  private async write(userId: number, facts: DraftFacts): Promise<DraftText> {
    const ai = await this.keys.aiChoices(userId);
    if (!ai) return templateDraft(facts);
    try {
      const answer = await completeWithBackup(ai, draftPrompt(facts), { maxTokens: 500 });
      const body = cleanAiBody(answer.text);
      return body ? { subject: draftSubject(facts), body } : templateDraft(facts);
    } catch (error) {
      this.logger.warn(`Follow-up draft AI failed for user ${userId}: ${getErrorMessage(error)}`);
      return templateDraft(facts);
    }
  }

  /** Your first and last name from My profile, else your display name. */
  private async nameOf(userId: number): Promise<string> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { name: true, profile: { select: { firstName: true, lastName: true } } },
    });
    const full = `${user.profile?.firstName ?? ''} ${user.profile?.lastName ?? ''}`.trim();
    return full || user.name;
  }
}
