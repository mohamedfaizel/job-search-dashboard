import { createHash } from 'node:crypto';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { apiError } from '../common/api-error';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { suppressionKeys } from './contact-store.service';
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
   * "Do not contact": deletes the person and keeps only a hash of their email (and of their
   * name at this company), so no later search saves or shows them again.
   */
  async block(userId: number, contactId: number): Promise<boolean> {
    const contact = await this.prisma.contact.findFirst({
      where: { id: contactId, userId },
      select: { email: true, nameKey: true, companyId: true },
    });
    if (!contact) throw notFound();
    const keys =
      contact.companyId === null
        ? contact.email
          ? [createHash('sha256').update(`email:${contact.email.toLowerCase()}`).digest('hex')]
          : []
        : suppressionKeys(contact, contact.companyId);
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
        },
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

function notFound() {
  return apiError(NotFoundException, 'CONTACT_NOT_FOUND', 'This contact is not yours');
}
