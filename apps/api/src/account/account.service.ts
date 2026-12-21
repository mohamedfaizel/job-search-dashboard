import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { verify } from '@node-rs/argon2';
import { apiError } from '../common/api-error';
import { PrismaService } from '../prisma/prisma.service';
import { AccountEraser } from './account-eraser';

/** Shown where a key or a Google sign-in was: that one is saved, never the secret itself. */
const SAVED = 'saved';

/**
 * Everything the app keeps about you, for "Download my data". Files (resume PDFs, photo) are
 * left out, only their names come along; keys, Google sign-ins and passwords never leave.
 */
const MY_DATA = {
  // Secrets stay out: the password hash and the 2-step login secret and backup codes.
  omit: {
    passwordHash: true,
    adoptedEnvKeys: true,
    totpSecret: true,
    totpPending: true,
    totpBackup: true,
  },
  include: {
    profile: { omit: { resumeFile: true } },
    documentStyle: { omit: { photo: true } },
    languageResumes: { omit: { file: true } },
    resumeBuilds: true,
    letterTemplates: true,
    stories: true,
    messageTemplates: true,
    savedAnswers: true,
    listedJobs: {
      include: { job: { omit: { raw: true }, include: { company: { select: { name: true } } } } },
    },
    hiddenJobs: true,
    applications: true,
    offerNotes: true,
    searchTipAnswers: true,
    applicationEvents: true,
    applyQueue: true,
    jobResumes: { omit: { file: true } },
    interviewPreps: true,
    jobFits: true,
    jobLanguages: true,
    jobTranslations: true,
    matcherResume: { omit: { rmResumeId: true } },
    jobMatches: true,
    tailored: { omit: { rmResumeId: true } },
    removedTerms: true,
    savedSearches: true,
    syncRuns: true,
    mailSuggestions: true,
    notifications: true,
    messages: true,
    keyRequests: true,
    tableSettings: true,
    apiKeys: { select: { kind: true, last4: true, model: true, createdAt: true } },
    poolKey: { select: { assignedAt: true } },
    gmailAccounts: {
      select: {
        email: true,
        connectedAt: true,
        lastSyncAt: true,
        sendGrantedAt: true,
        draftGrantedAt: true,
      },
    },
    googleCalendar: { select: { email: true, connectedAt: true } },
    pushTokens: { select: { createdAt: true } },
    sessions: { select: { createdAt: true, expiresAt: true } },
    contacts: {
      omit: { nameKey: true },
      include: { jobs: true, evidence: { omit: { quoteHash: true } }, emailChecks: true },
    },
    // Only hashes: the address itself is never stored for a "do not contact".
    suppressions: true,
    peopleSearches: true,
    companyWebsites: { include: { company: { select: { name: true } } } },
    // How many limited People actions (AI improve, searches) you used per day or hour.
    peopleUsage: true,
    // People you said are different people ("Keep separate").
    contactSeparations: true,
    // Messages you prepared to people, every saved version, and their history.
    outreachThreads: { include: { messages: true, events: { omit: { dedupeKey: true } } } },
    // Mails you approved for sending with Gmail (G2): to whom, when, and how it went.
    sendAttempts: { omit: { userId: true } },
  },
} as const;

@Injectable()
export class AccountService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eraser: AccountEraser,
  ) {}

  /** All your data as JSON text, the contents of my-data.json. */
  async myData(userId: number, now = new Date()): Promise<string> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, ...MY_DATA });
    const { apiKeys, poolKey, gmailAccounts, googleCalendar, ...rest } = user;
    const data = {
      exportedAt: now,
      ...rest,
      apiKeys: apiKeys.map((key) => ({ ...key, key: SAVED })),
      poolKey: poolKey ? { ...poolKey, key: SAVED } : null,
      gmailAccounts: gmailAccounts.map((account) => ({ ...account, signIn: SAVED })),
      googleCalendar: googleCalendar ? { ...googleCalendar, signIn: SAVED } : null,
    };
    return JSON.stringify(data, null, 2);
  }

  /**
   * True when you are the only admin who can log in: then you can't delete yourself, or nobody
   * would be left to run the app.
   */
  async isLastAdmin(userId: number): Promise<boolean> {
    const me = await this.prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
    if (me?.role !== 'ADMIN') return false;
    const others = await this.prisma.user.count({
      where: { role: 'ADMIN', disabledAt: null, id: { not: userId } },
    });
    return others === 0;
  }

  /** Deletes your account at once, after your email and password were right. */
  async deleteMyAccount(userId: number, email: string, password: string): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const sameEmail = email.trim().toLowerCase() === user.email.toLowerCase();
    const ok = await verify(user.passwordHash, password);
    if (!sameEmail || !ok) {
      throw apiError(BadRequestException, 'WRONG_LOGIN', 'Wrong email or password');
    }
    if (await this.isLastAdmin(userId)) {
      throw apiError(
        ForbiddenException,
        'LAST_ADMIN',
        'Make someone else admin first, so the app still has an admin',
      );
    }
    await this.eraser.erase(userId);
  }
}
