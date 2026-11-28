import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { apiError } from '../common/api-error';
import { getErrorMessage } from '../common/errors';
import type { Role } from '../generated/prisma/client';
import { GmailClient } from '../gmail/gmail.client';
import { decryptToken, tokenKey } from '../gmail/token-crypto';
import { PrismaService } from '../prisma/prisma.service';
import { ResumeMatcherClient } from '../resume-matcher/resume-matcher.client';
import type { AdminUserModel } from './admin.model';

const USER_FIELDS = {
  id: true,
  name: true,
  email: true,
  role: true,
  createdAt: true,
  lastSeenAt: true,
  disabledAt: true,
} as const;

/**
 * Admin › Users. Admins manage accounts (role, on or off, delete) and see counts only: no
 * jobs, resumes, letters or keys of anyone else ever come back from here.
 *
 * Nobody changes their own account here, so the admin doing it always stays an admin who can
 * log in: the app can't lose its last admin.
 */
@Injectable()
export class AdminService {
  private readonly logger = new Logger(AdminService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly google: GmailClient,
    private readonly resumeMatcher: ResumeMatcherClient,
  ) {}

  async users(): Promise<AdminUserModel[]> {
    const monthStart = new Date();
    monthStart.setUTCDate(1);
    monthStart.setUTCHours(0, 0, 0, 0);
    const [users, keys, imports] = await Promise.all([
      this.prisma.user.findMany({
        select: USER_FIELDS,
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      }),
      this.prisma.apiKey.findMany({ where: { kind: 'JOBHUNTER' }, select: { userId: true } }),
      this.prisma.syncRun.groupBy({
        by: ['userId'],
        where: { userId: { not: null }, finishedAt: { gte: monthStart } },
        _count: { _all: true },
      }),
    ]);
    const withKey = new Set(keys.map((key) => key.userId));
    const importCount = new Map(imports.map((row) => [row.userId, row._count._all]));
    return users.map((user) => ({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      joinedAt: user.createdAt,
      lastSeenAt: user.lastSeenAt,
      disabled: user.disabledAt !== null,
      hasJobKey: withKey.has(user.id),
      importsThisMonth: importCount.get(user.id) ?? 0,
    }));
  }

  async setRole(adminId: number, userId: number, role: Role): Promise<AdminUserModel> {
    await this.target(adminId, userId);
    await this.prisma.user.update({ where: { id: userId }, data: { role } });
    return this.one(userId);
  }

  async setDisabled(adminId: number, userId: number, disabled: boolean): Promise<AdminUserModel> {
    const user = await this.target(adminId, userId);
    await this.prisma.user.update({
      where: { id: userId },
      // Switching on again keeps nothing of the old date.
      data: { disabledAt: disabled ? (user.disabledAt ?? new Date()) : null },
    });
    // Switched off: every login ends, so switching on again doesn't bring old cookies back.
    if (disabled) await this.prisma.session.deleteMany({ where: { userId } });
    return this.one(userId);
  }

  /** Deletes the account and everything in it (every table that belongs to a user cascades). */
  async remove(adminId: number, userId: number, confirmEmail: string): Promise<number> {
    const user = await this.target(adminId, userId);
    if (confirmEmail.trim().toLowerCase() !== user.email.toLowerCase()) {
      throw apiError(
        BadRequestException,
        'CONFIRM_EMAIL_MISMATCH',
        'Type the email of the account you delete',
      );
    }
    const outside = await this.copiesOutside(userId);
    await this.prisma.user.delete({ where: { id: userId } });
    await this.forgetOutside(outside);
    return userId;
  }

  /**
   * What the account left outside our database: Google sign-ins (Gmail, Calendar) and its
   * resumes inside Resume-Matcher. Read before the delete, which takes the rows with it.
   */
  private async copiesOutside(userId: number) {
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
  private async forgetOutside({
    googleTokens,
    rmResumes,
  }: Awaited<ReturnType<AdminService['copiesOutside']>>): Promise<void> {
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

  private async target(adminId: number, userId: number) {
    if (adminId === userId) {
      throw apiError(
        BadRequestException,
        'NOT_ON_YOURSELF',
        'You can’t change your own account here. Ask another admin',
      );
    }
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: USER_FIELDS });
    if (!user) throw apiError(NotFoundException, 'USER_NOT_FOUND', 'This account no longer exists');
    return user;
  }

  private async one(userId: number): Promise<AdminUserModel> {
    const found = (await this.users()).find((user) => user.id === userId);
    if (!found)
      throw apiError(NotFoundException, 'USER_NOT_FOUND', 'This account no longer exists');
    return found;
  }
}
