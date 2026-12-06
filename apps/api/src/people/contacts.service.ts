import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { apiError } from '../common/api-error';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ANY_COMPANY, BlockKeys } from './block-keys.service';
import { roleRank } from './indicators';
import { PeopleService } from './people.service';

type Tx = Prisma.TransactionClient;

export interface PeopleSummary {
  contacts: number;
  jobs: number;
  blocked: number;
  hasData: boolean;
}

/**
 * Managing your saved people: counts for the job list, the summary in Settings › Account, and
 * the privacy actions (delete one, "do not contact", delete all, merge two you know are one).
 * Every query is limited to your own contacts.
 */
@Injectable()
export class ContactsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly people: PeopleService,
    private readonly keys: BlockKeys,
  ) {}

  /**
   * How many people each of your jobs has, for the gold count on My Jobs. Legal contacts
   * (Impressum) and people you marked "Not relevant" don't count. Empty when People is off.
   */
  async countsPerJob(userId: number): Promise<{ jobId: string; count: number }[]> {
    if (!(await this.people.enabledFor(userId))) return [];
    const rows = await this.prisma.contactJob.groupBy({
      by: ['jobId'],
      where: { userId, state: { not: 'NOT_RELEVANT' }, roleKind: { not: 'LEGAL' } },
      _count: { _all: true },
    });
    return rows.map((row) => ({ jobId: row.jobId, count: row._count._all }));
  }

  /**
   * For Settings › Account: how many people, on how many jobs, and how many you blocked. It works
   * even when People is switched off for you, so you can always see and erase what is kept.
   */
  async summary(userId: number): Promise<PeopleSummary> {
    const [contacts, jobs, blocked, searches, websites] = await Promise.all([
      this.prisma.contact.count({ where: { userId } }),
      this.prisma.contactJob.groupBy({ by: ['jobId'], where: { userId } }),
      this.prisma.contactSuppression.count({ where: { userId } }),
      this.prisma.peopleSearch.count({ where: { userId } }),
      this.prisma.companyWebsite.count({ where: { userId } }),
    ]);
    return {
      contacts,
      jobs: jobs.length,
      blocked,
      hasData: contacts + blocked + searches + websites > 0,
    };
  }

  /**
   * Deletes one person with all their proof. They can be found again by a new search. Like every
   * privacy action here, it works even when People is switched off for you (right to erasure).
   */
  async delete(userId: number, contactId: number): Promise<boolean> {
    const { count } = await this.prisma.contact.deleteMany({ where: { id: contactId, userId } });
    if (count === 0) throw notFound();
    return true;
  }

  /**
   * "Do not contact": deletes the person and keeps only codes of their email and of their name
   * at their company, so no later search saves or shows them again. A person with no company
   * of their own is blocked at the companies of their jobs; with none at all, by name at any
   * company (L2), so a block is never saved empty. Works even when People is off for you.
   */
  async block(userId: number, contactId: number): Promise<boolean> {
    const contact = await this.prisma.contact.findFirst({
      where: { id: contactId, userId },
      select: {
        email: true,
        nameKey: true,
        companyId: true,
        jobs: { select: { job: { select: { companyId: true } } } },
      },
    });
    if (!contact) throw notFound();
    if (!contact.nameKey.trim() && !contact.email) {
      throw apiError(
        BadRequestException,
        'CONTACT_BLOCK_IMPOSSIBLE',
        'This person has no name or email we could block. Delete them instead.',
      );
    }
    const companies = new Set<number>(contact.jobs.map((link) => link.job.companyId));
    if (contact.companyId !== null) companies.add(contact.companyId);
    const keys = this.keys.forBlock(contact, companies.size > 0 ? [...companies] : [ANY_COMPANY]);
    await this.prisma.$transaction([
      this.prisma.contactSuppression.createMany({
        data: keys.map((keyHash) => ({ userId, keyHash, reason: 'USER' })),
        skipDuplicates: true,
      }),
      this.prisma.contact.deleteMany({ where: { id: contactId, userId } }),
    ]);
    return true;
  }

  /**
   * Takes one email address off your "do not contact" list (M5): you type it, its code is
   * found and removed. Returns how many entries were removed (0: it was not on the list).
   */
  async unblockEmail(userId: number, email: string): Promise<number> {
    const address = email.trim().toLowerCase();
    if (!address.includes('@')) {
      throw apiError(BadRequestException, 'CONTACT_EMAIL_INVALID', 'Enter an email address');
    }
    const keyHash = this.keys.forLookup({ email: address, nameKey: '' }, []);
    const { count } = await this.prisma.contactSuppression.deleteMany({
      where: { userId, keyHash: { in: keyHash } },
    });
    return count;
  }

  /** Empties your "do not contact" list (M5). You choose it; nothing else clears it. */
  async clearBlocked(userId: number): Promise<number> {
    const { count } = await this.prisma.contactSuppression.deleteMany({ where: { userId } });
    return count;
  }

  /**
   * "Keep separate" (L1): this person and every other one of yours with the same name are
   * different people. Saved, so "Possibly the same person" does not come back after a reload or
   * a new search. Returns how many pairs were saved.
   */
  async keepSeparate(userId: number, contactId: number): Promise<number> {
    await this.people.assertEnabled(userId);
    const contact = await this.prisma.contact.findFirst({
      where: { id: contactId, userId },
      select: { nameKey: true },
    });
    if (!contact) throw notFound();
    const others = await this.prisma.contact.findMany({
      where: { userId, nameKey: contact.nameKey, id: { not: contactId } },
      select: { id: true },
    });
    const { count } = await this.prisma.contactSeparate.createMany({
      data: others.map(({ id }) => ({
        userId,
        contactId: Math.min(id, contactId),
        otherId: Math.max(id, contactId),
      })),
      skipDuplicates: true,
    });
    return count;
  }

  /**
   * Deletes all your people, searches and the company websites you typed. Your "do not contact"
   * list stays, so those people are never found again; it is cleared on its own.
   */
  async deleteAll(userId: number): Promise<number> {
    const [removed] = await this.prisma.$transaction([
      this.prisma.contact.deleteMany({ where: { userId } }),
      this.prisma.peopleSearch.deleteMany({ where: { userId } }),
      this.prisma.companyWebsite.deleteMany({ where: { userId } }),
    ]);
    return removed.count;
  }

  /**
   * You decided two people are the same person: everything of `mergeId` (jobs, proof, email
   * checks) moves to `keepId`, then `mergeId` is deleted. Never done without you.
   */
  async merge(userId: number, keepId: number, mergeId: number): Promise<boolean> {
    await this.people.assertEnabled(userId);
    if (keepId === mergeId) {
      throw apiError(BadRequestException, 'CONTACT_NOT_FOUND', 'Pick two different people');
    }
    await this.prisma.$transaction(async (tx) => {
      const both = await tx.contact.findMany({
        where: { id: { in: [keepId, mergeId] }, userId },
        select: { id: true, email: true, title: true, companyId: true, lastActivityAt: true },
      });
      const keep = both.find((c) => c.id === keepId);
      const gone = both.find((c) => c.id === mergeId);
      if (!keep || !gone) throw notFound();
      if (keep.email && gone.email && keep.email !== gone.email) {
        throw apiError(
          BadRequestException,
          'CONTACT_MERGE_EMAILS',
          'These two have different email addresses, so they are kept apart.',
        );
      }
      await this.moveJobs(tx, keepId, mergeId);
      await this.moveThreads(tx, keepId, mergeId);
      await this.moveProof(tx, keepId, mergeId);
      await tx.contact.delete({ where: { id: mergeId } });
      await tx.contact.update({
        where: { id: keepId },
        data: {
          email: keep.email ?? gone.email,
          title: keep.title ?? gone.title,
          companyId: keep.companyId ?? gone.companyId,
          lastActivityAt:
            keep.lastActivityAt > gone.lastActivityAt ? keep.lastActivityAt : gone.lastActivityAt,
        },
      });
    });
    return true;
  }

  /** Job links: a job both are on keeps the better role and your Keep choice. */
  private async moveJobs(tx: Tx, keepId: number, mergeId: number): Promise<void> {
    const links = await tx.contactJob.findMany({ where: { contactId: mergeId } });
    for (const link of links) {
      const mine = await tx.contactJob.findUnique({
        where: { contactId_jobId: { contactId: keepId, jobId: link.jobId } },
      });
      if (!mine) {
        await tx.contactJob.create({
          data: {
            contactId: keepId,
            jobId: link.jobId,
            userId: link.userId,
            roleKind: link.roleKind,
            state: link.state,
            sentAt: link.sentAt,
          },
        });
        continue;
      }
      await tx.contactJob.update({
        where: { contactId_jobId: { contactId: keepId, jobId: link.jobId } },
        data: {
          roleKind:
            roleRank(link.roleKind) > roleRank(mine.roleKind) ? link.roleKind : mine.roleKind,
          state: mine.state === 'NEW' ? link.state : mine.state,
          // "I sent it" on either: keep the newer date (L3).
          sentAt: newer(mine.sentAt, link.sentAt),
        },
      });
    }
  }

  /**
   * Messages go with the person (their job links were moved first). When both have a message of
   * the same kind on the same job, the one changed last is kept and the other is deleted.
   */
  private async moveThreads(tx: Tx, keepId: number, mergeId: number): Promise<void> {
    const threads = await tx.outreachThread.findMany({ where: { contactId: mergeId } });
    for (const thread of threads) {
      const mine = await tx.outreachThread.findFirst({
        where: { contactId: keepId, jobId: thread.jobId, purpose: thread.purpose },
        select: { id: true, updatedAt: true },
      });
      if (mine && mine.updatedAt >= thread.updatedAt) {
        await tx.outreachThread.delete({ where: { id: thread.id } });
        continue;
      }
      if (mine) await tx.outreachThread.delete({ where: { id: mine.id } });
      await tx.outreachThread.updateMany({
        where: { id: thread.id },
        data: { contactId: keepId },
      });
    }
  }

  /** Proof and email checks; ones the kept person already has are not copied twice. */
  private async moveProof(tx: Tx, keepId: number, mergeId: number): Promise<void> {
    const evidence = await tx.contactEvidence.findMany({ where: { contactId: mergeId } });
    await tx.contactEvidence.createMany({
      data: evidence.map((row) => ({
        contactId: keepId,
        source: row.source,
        url: row.url,
        jobId: row.jobId,
        quote: row.quote,
        quoteHash: row.quoteHash,
        quoteMatched: row.quoteMatched,
        byAi: row.byAi,
        readAt: row.readAt,
      })),
      skipDuplicates: true,
    });
    const checks = await tx.contactEmailCheck.findMany({ where: { contactId: mergeId } });
    await tx.contactEmailCheck.createMany({
      data: checks.map((row) => ({
        contactId: keepId,
        state: row.state,
        source: row.source,
        url: row.url,
        checkedAt: row.checkedAt,
      })),
      skipDuplicates: true,
    });
  }
}

/** The later of two dates; null only when both are. */
export function newer(a: Date | null, b: Date | null): Date | null {
  if (!a) return b;
  if (!b) return a;
  return a > b ? a : b;
}

function notFound() {
  return apiError(NotFoundException, 'CONTACT_NOT_FOUND', 'This contact is not yours');
}
