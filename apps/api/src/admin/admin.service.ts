import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AccountEraser } from '../account/account-eraser';
import { apiError } from '../common/api-error';
import type { Role } from '../generated/prisma/client';
import { NotificationsService } from '../notifications/notifications.service';
import { startOfUtcDay } from '../people/outreach/gmail-send.service';
import { ALLOWLIST_MAX } from '../people/people-access';
import { PrismaService } from '../prisma/prisma.service';
import type { AdminUserModel } from './admin.model';
import type { AdminGmailSendingModel } from './gmail-sending.model';

const USER_FIELDS = {
  id: true,
  name: true,
  email: true,
  role: true,
  createdAt: true,
  lastSeenAt: true,
  disabledAt: true,
  peopleAllowed: true,
  peopleAllowedAt: true,
  peopleAllowedBy: true,
} as const;

/** Bell note for an account an admin put on the People allowlist. */
export const PEOPLE_ALLOWED = 'PEOPLE_ALLOWED';

/**
 * Admin › Users. Admins manage accounts (role, on or off, delete) and see counts only: no
 * jobs, resumes, letters or keys of anyone else ever come back from here.
 *
 * Nobody changes their own account here, so the admin doing it always stays an admin who can
 * log in: the app can't lose its last admin.
 */
@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eraser: AccountEraser,
    private readonly bell: NotificationsService,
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
    const names = new Map(users.map((user) => [user.id, user.name]));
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
      peopleAllowed: user.peopleAllowed,
      peopleAllowedAt: user.peopleAllowedAt,
      peopleAllowedByName:
        user.peopleAllowedBy === null ? null : (names.get(user.peopleAllowedBy) ?? null),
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

  /** People Intelligence allowlist: used while the rollout is "Admins and chosen accounts". */
  /**
   * Puts an account on the People allowlist, or takes it off. At most 10 at once (counted under
   * a lock, so two admins can't both add the 10th). Who added it and when are kept, and the
   * person gets a bell note. Taken off: People hides at once; their contacts can still be seen,
   * exported and deleted.
   */
  async setPeopleAllowed(
    adminId: number,
    userId: number,
    allowed: boolean,
    now = new Date(),
  ): Promise<AdminUserModel> {
    const user = await this.target(adminId, userId);
    if (allowed === user.peopleAllowed) return this.one(userId);
    if (!allowed) {
      await this.prisma.user.update({
        where: { id: userId },
        data: { peopleAllowed: false, peopleAllowedAt: null, peopleAllowedBy: null },
      });
      return this.one(userId);
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('jsh:people-allowlist'))`;
      const onList = await tx.user.count({ where: { peopleAllowed: true } });
      if (onList >= ALLOWLIST_MAX) {
        throw apiError(
          ConflictException,
          'ALLOWLIST_FULL',
          `The People allowlist holds at most ${String(ALLOWLIST_MAX)} accounts`,
          { max: ALLOWLIST_MAX },
        );
      }
      await tx.user.update({
        where: { id: userId },
        data: { peopleAllowed: true, peopleAllowedAt: now, peopleAllowedBy: adminId },
      });
    });
    await this.bell.push(
      userId,
      PEOPLE_ALLOWED,
      { searchName: '', count: 1, fitMin: 0, jobs: [] },
      `${PEOPLE_ALLOWED}:${String(userId)}:${now.toISOString()}`,
    );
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
    await this.eraser.erase(userId);
    return userId;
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

  /** Gmail sending in numbers (counts only, like the rest of Admin). */
  async gmailSending(now = new Date()): Promise<AdminGmailSendingModel> {
    const [allowed, sentToday, unknown] = await Promise.all([
      this.prisma.gmailAccount.findMany({
        where: { sendToken: { not: null } },
        distinct: ['userId'],
        select: { userId: true },
      }),
      this.prisma.outreachSendAttempt.count({
        where: { status: 'SENT', sentAt: { gte: startOfUtcDay(now) } },
      }),
      this.prisma.outreachSendAttempt.count({ where: { status: 'UNKNOWN' } }),
    ]);
    return { usersAllowed: allowed.length, sentToday, unknown };
  }
}
