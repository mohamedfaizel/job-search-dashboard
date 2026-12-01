import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { getErrorMessage } from '../common/errors';
import { GmailClient } from '../gmail/gmail.client';
import { decryptToken, tokenKey } from '../gmail/token-crypto';
import { PrismaService } from '../prisma/prisma.service';
import { ResumeMatcherClient } from '../resume-matcher/resume-matcher.client';

/** What an account left outside our database, read before the delete takes the rows with it. */
interface OutsideCopies {
  googleTokens: string[];
  rmResumes: string[];
}

/**
 * Deletes an account and everything in it: every table that belongs to a user cascades, a lent
 * Key pool token goes back to the pool, and the copies outside our database (Google sign-ins,
 * Resume-Matcher resumes) are cancelled too. Used by Admin › Users and by Settings › Account.
 */
@Injectable()
export class AccountEraser {
  private readonly logger = new Logger(AccountEraser.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly google: GmailClient,
    private readonly resumeMatcher: ResumeMatcherClient,
  ) {}

  async erase(userId: number): Promise<void> {
    const outside = await this.copiesOutside(userId);
    await this.prisma.$transaction([
      // Back in the pool with a fresh limit, ready for the next person.
      this.prisma.poolKey.updateMany({
        where: { userId },
        data: { userId: null, assignedAt: null, used: 0 },
      }),
      this.prisma.user.delete({ where: { id: userId } }),
    ]);
    await this.forgetOutside(outside);
  }

  /** Google sign-ins (Gmail, Calendar) and the account's resumes inside Resume-Matcher. */
  private async copiesOutside(userId: number): Promise<OutsideCopies> {
    const [gmail, calendar, master, tailored] = await Promise.all([
      this.prisma.gmailAccount.findMany({ where: { userId }, select: { refreshToken: true } }),
      this.prisma.googleCalendar.findUnique({ where: { userId }, select: { refreshToken: true } }),
      this.prisma.matcherResume.findUnique({ where: { userId }, select: { rmResumeId: true } }),
      this.prisma.tailoredResume.findMany({
        where: { userId, rmResumeId: { not: null } },
        select: { rmResumeId: true },
      }),
    ]);
    return {
      googleTokens: [...gmail, ...(calendar ? [calendar] : [])].map((row) => row.refreshToken),
      rmResumes: [master?.rmResumeId, ...tailored.map((row) => row.rmResumeId)].filter(
        (id): id is string => Boolean(id),
      ),
    };
  }

  /**
   * Cancels the Google access at Google and deletes the Resume-Matcher copies. Best effort:
   * the account is already gone, so a service that is down only gets a line in the log.
   */
  private async forgetOutside({ googleTokens, rmResumes }: OutsideCopies): Promise<void> {
    const key = tokenKey(this.config);
    const tasks = [
      ...googleTokens.map((stored) => async () => {
        if (stored) await this.google.revoke(decryptToken(stored, key));
      }),
      ...(this.resumeMatcher.isConfigured
        ? rmResumes.map((id) => () => this.resumeMatcher.deleteResume(id))
        : []),
    ];
    const results = await Promise.allSettled(tasks.map((task) => task()));
    const failed = results.filter((result) => result.status === 'rejected');
    if (failed.length > 0) {
      this.logger.warn(
        `Deleted account: ${String(failed.length)} outside copies left (${getErrorMessage(
          (failed[0] as PromiseRejectedResult).reason,
        )})`,
      );
    }
  }
}
