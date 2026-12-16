import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { toString as qrSvg } from 'qrcode';
import { apiError } from '../../common/api-error';
import type { User } from '../../generated/prisma/client';
import type { GoogleGrant } from '../../gmail/gmail.client';
import { GmailClient, LOGIN_SCOPES } from '../../gmail/gmail.client';
import { makeState, readState } from '../../gmail/oauth-state';
import { decryptToken, encryptToken, tokenKey, tokenSecret } from '../../gmail/token-crypto';
import { buildMime, newMailId } from '../../people/outreach/mime';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthService, toUserModel } from '../auth.service';
import { codeMail } from './code-mail';
import {
  CODE_MINUTES,
  CODE_TRIES,
  hashCode,
  maskEmail,
  newBackupCodes,
  newCode,
  newTotpSecret,
  otpauthUrl,
  RESEND_SECONDS,
  sameHash,
  totpOk,
} from './codes';
import type { AuthStep, TwoStepSetup, TwoStepStatus } from './steps.model';
import { AuthNext } from './steps.model';

/** Marks a Google sign-in that logs you in (not one that connects Gmail). */
export const LOGIN = 'login.';
const TICKET_MINUTES = 15;

interface Ticket {
  sub: number;
  typ: 'login-step';
  step: AuthNext;
}

/**
 * Everything between "Log in" and being logged in: the emailed code that proves your address,
 * 2-step login with an authenticator app, and Sign in with Google. Each step hands back a
 * short-lived signed ticket; only the last step sets the session cookie (in the resolver).
 */
@Injectable()
export class LoginStepsService {
  private readonly logger = new Logger(LoginStepsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly auth: AuthService,
    private readonly google: GmailClient,
    private readonly config: ConfigService,
  ) {}

  private get key(): Buffer {
    return tokenKey(this.config);
  }

  /** What this user must do next: prove the email, type a 2-step code, or nothing. */
  async next(user: User, now = new Date()): Promise<AuthStep> {
    if (!user.emailVerifiedAt) {
      const sent = await this.sendCode(user, now);
      // No admin Gmail can send codes (a new server, or Gmail not connected): the app still
      // works, the address just isn't checked.
      if (!sent) {
        user = await this.prisma.user.update({
          where: { id: user.id },
          data: { emailVerifiedAt: now },
        });
      } else {
        return this.step(user, AuthNext.EMAIL_CODE, RESEND_SECONDS);
      }
    }
    if (user.totpSecret) return this.step(user, AuthNext.TWO_STEP, null);
    return {
      next: AuthNext.DONE,
      user: toUserModel(user),
      ticket: null,
      sentTo: null,
      resendIn: null,
    };
  }

  private async step(user: User, next: AuthNext, resendIn: number | null): Promise<AuthStep> {
    const payload: Ticket = { sub: user.id, typ: 'login-step', step: next };
    const ticket = await this.jwt.signAsync({ ...payload }, { expiresIn: TICKET_MINUTES * 60 });
    return {
      next,
      user: null,
      ticket,
      sentTo: next === AuthNext.EMAIL_CODE ? maskEmail(user.email) : null,
      resendIn,
    };
  }

  /** The user a valid ticket for this step belongs to. */
  private async ticketUser(ticket: string, step: AuthNext): Promise<User> {
    let payload: Partial<Ticket>;
    try {
      payload = await this.jwt.verifyAsync<Partial<Ticket>>(ticket);
    } catch {
      throw apiError(
        UnauthorizedException,
        'CODE_EXPIRED',
        'This login took too long. Start again',
      );
    }
    if (payload.typ !== 'login-step' || payload.step !== step || typeof payload.sub !== 'number') {
      throw apiError(
        UnauthorizedException,
        'CODE_EXPIRED',
        'This login took too long. Start again',
      );
    }
    const user = await this.prisma.user.findUnique({ where: { id: payload.sub } });
    if (!user) throw apiError(UnauthorizedException, 'CODE_EXPIRED', 'Start again');
    if (user.disabledAt) {
      throw apiError(ForbiddenException, 'ACCOUNT_DISABLED', 'This account is switched off');
    }
    return user;
  }

  /**
   * Emails a new 6-digit code from an admin's connected Gmail. Returns false when no admin
   * Gmail can send (so there's nobody to send it). Only the code's hash is saved.
   */
  private async sendCode(user: User, now: Date): Promise<boolean> {
    const sender = await this.prisma.gmailAccount.findFirst({
      where: {
        user: { role: 'ADMIN', disabledAt: null },
        OR: [{ sendToken: { not: null } }, { draftToken: { not: null } }],
      },
      orderBy: { connectedAt: 'asc' },
    });
    const token = sender?.sendToken ?? sender?.draftToken;
    if (!sender || !token || !this.google.configured) {
      this.logger.warn('No admin Gmail can send login codes: email not checked');
      return false;
    }
    const code = newCode();
    const mail = codeMail(code, user.locale);
    const access = await this.google.accessToken(decryptToken(token, this.key));
    const raw = buildMime(
      {
        from: sender.email,
        to: user.email,
        subject: mail.subject,
        body: mail.body,
        sourceLine: '',
      },
      newMailId(sender.email),
      now,
    );
    await this.google.sendMail(access, raw);
    const data = {
      codeHash: hashCode(code),
      expiresAt: new Date(now.getTime() + CODE_MINUTES * 60_000),
      tries: 0,
      sentAt: now,
    };
    await this.prisma.loginCode.upsert({
      where: { userId: user.id },
      create: { userId: user.id, ...data },
      update: data,
    });
    return true;
  }

  /** "Send again": a new code, at most once every 45 seconds. */
  async resend(ticket: string, now = new Date()): Promise<AuthStep> {
    const user = await this.ticketUser(ticket, AuthNext.EMAIL_CODE);
    const last = await this.prisma.loginCode.findUnique({ where: { userId: user.id } });
    const wait = last
      ? Math.ceil((last.sentAt.getTime() + RESEND_SECONDS * 1000 - now.getTime()) / 1000)
      : 0;
    if (wait > 0) {
      throw apiError(BadRequestException, 'CODE_WAIT', `Wait ${String(wait)} seconds`, {
        seconds: wait,
      });
    }
    await this.sendCode(user, now);
    return this.step(user, AuthNext.EMAIL_CODE, RESEND_SECONDS);
  }

  /** Checks the code for this step; returns the next step, or DONE with the user. */
  async confirm(ticket: string, code: string, step: AuthNext, now = new Date()): Promise<AuthStep> {
    const user = await this.ticketUser(ticket, step);
    if (step === AuthNext.EMAIL_CODE) {
      await this.checkEmailCode(user, code, now);
      const verified = await this.prisma.user.update({
        where: { id: user.id },
        data: { emailVerifiedAt: now, loginCode: { delete: true } },
      });
      return this.next(verified, now);
    }
    await this.checkTwoStep(user, code, now);
    return {
      next: AuthNext.DONE,
      user: toUserModel(user),
      ticket: null,
      sentTo: null,
      resendIn: null,
    };
  }

  private async checkEmailCode(user: User, code: string, now: Date): Promise<void> {
    const row = await this.prisma.loginCode.findUnique({ where: { userId: user.id } });
    if (!row || row.expiresAt <= now || row.tries >= CODE_TRIES) {
      throw apiError(BadRequestException, 'CODE_EXPIRED', 'This code expired. Send a new one');
    }
    if (!sameHash(row.codeHash, hashCode(code))) {
      await this.prisma.loginCode.update({
        where: { id: row.id },
        data: { tries: { increment: 1 } },
      });
      throw apiError(BadRequestException, 'CODE_WRONG', 'That code is not right');
    }
  }

  /** An authenticator code, or one backup code (which is then used up). */
  private async checkTwoStep(user: User, code: string, now: Date): Promise<void> {
    const secret = user.totpSecret ? decryptToken(user.totpSecret, this.key) : null;
    if (secret && totpOk(secret, code, now.getTime())) return;
    const given = hashCode(code);
    const backup = user.totpBackup.find((stored) => sameHash(stored, given));
    if (!backup) throw apiError(BadRequestException, 'CODE_WRONG', 'That code is not right');
    await this.prisma.user.update({
      where: { id: user.id },
      data: { totpBackup: user.totpBackup.filter((stored) => stored !== backup) },
    });
  }

  // ---- 2-step login in Settings › Account ----

  async twoStepStatus(userId: number): Promise<TwoStepStatus> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    return {
      on: user.totpSecret !== null,
      since: user.totpEnabledAt,
      backupLeft: user.totpBackup.length,
    };
  }

  /** A new secret to scan. It only counts once you type its first code. */
  async startTwoStep(userId: number): Promise<TwoStepSetup> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (user.totpSecret) {
      throw apiError(BadRequestException, 'TWO_STEP_ON', '2-step login is already on');
    }
    const secret = newTotpSecret();
    await this.prisma.user.update({
      where: { id: userId },
      data: { totpPending: encryptToken(secret, this.key) },
    });
    const link = otpauthUrl(secret, user.email);
    return { secret, link, qrSvg: await qrSvg(link, { type: 'svg', margin: 1 }) };
  }

  /** The first code fits: 2-step login is on. Returns the 10 backup codes, shown only now. */
  async confirmTwoStep(userId: number, code: string, now = new Date()): Promise<string[]> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const secret = user.totpPending ? decryptToken(user.totpPending, this.key) : null;
    if (!secret) throw apiError(BadRequestException, 'TWO_STEP_NOT_STARTED', 'Start again');
    if (!totpOk(secret, code, now.getTime())) {
      throw apiError(BadRequestException, 'CODE_WRONG', 'That code is not right');
    }
    const backup = newBackupCodes();
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        totpSecret: user.totpPending,
        totpPending: null,
        totpEnabledAt: now,
        totpBackup: backup.map(hashCode),
      },
    });
    return backup;
  }

  /** Turns 2-step login off; needs a current code (or a backup code). */
  async stopTwoStep(userId: number, code: string, now = new Date()): Promise<boolean> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!user.totpSecret) return true;
    await this.checkTwoStep(user, code, now);
    await this.prisma.user.update({
      where: { id: userId },
      data: { totpSecret: null, totpPending: null, totpEnabledAt: null, totpBackup: [] },
    });
    return true;
  }

  // ---- Sign in with Google ----

  /**
   * Google's sign-in page, or null when Google isn't set up. The invite link (when sign-up is
   * invite only) travels in the signed state, so a new account can still use it.
   */
  googleUrl(app: boolean, invite?: string | null): string | null {
    if (!this.google.configured) return null;
    const carried = Buffer.from(invite ?? '', 'utf8').toString('base64url');
    const state = `${app ? 'app.' : ''}${LOGIN}${carried}~${makeState(0, tokenSecret(this.config))}`;
    return this.google.authUrl(state, LOGIN_SCOPES);
  }

  /** The invite inside a login state, or throws when the state is forged or too old. */
  private readLoginState(state: string): string | null {
    const rest = state.replace(/^app\./, '').slice(LOGIN.length);
    const cut = rest.indexOf('~');
    const signed = rest.slice(cut + 1);
    if (cut < 0 || readState(signed, tokenSecret(this.config)) !== 0) {
      throw apiError(UnauthorizedException, 'GOOGLE_FAILED', 'Google sign-in failed. Try again');
    }
    return Buffer.from(rest.slice(0, cut), 'base64url').toString('utf8') || null;
  }

  /**
   * Google came back: find your account by Google id or email, or make one (sign-up rules and
   * invites apply, as for email sign-up). Google already checked the email, so no code is sent.
   */
  async googleFinish(code: string | undefined, state: string): Promise<AuthStep> {
    const invite = this.readLoginState(state);
    if (!code)
      throw apiError(UnauthorizedException, 'GOOGLE_DENIED', 'Google sign-in was canceled');
    let grant: GoogleGrant;
    try {
      grant = await this.google.exchangeCode(code);
    } catch (failure) {
      this.logger.warn(`Google sign-in failed: ${String(failure)}`);
      throw apiError(UnauthorizedException, 'GOOGLE_FAILED', 'Google sign-in failed. Try again');
    }
    if (!grant.emailVerified || !grant.sub) {
      throw apiError(
        UnauthorizedException,
        'GOOGLE_UNVERIFIED',
        'Google has not checked this email',
      );
    }
    const email = grant.email.trim().toLowerCase();
    const found =
      (await this.prisma.user.findUnique({ where: { googleId: grant.sub } })) ??
      (await this.prisma.user.findUnique({ where: { email } }));
    let user: User;
    if (found) {
      if (found.disabledAt) {
        throw apiError(ForbiddenException, 'ACCOUNT_DISABLED', 'This account is switched off');
      }
      user = await this.prisma.user.update({
        where: { id: found.id },
        data: { googleId: grant.sub, emailVerifiedAt: found.emailVerifiedAt ?? new Date() },
      });
    } else {
      // A random password nobody knows: this account logs in with Google.
      user = await this.auth.signUp(
        {
          email,
          name: grant.name || email.split('@')[0] || email,
          password: randomBytes(24).toString('base64url'),
          invite,
        },
        { googleId: grant.sub, emailVerifiedAt: new Date() },
      );
    }
    return this.next(user);
  }
}
