import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type {
  ContactRoleKind,
  ContactSource,
  EmailState,
  Prisma,
} from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { roleRank } from './indicators';
import { quoteHash } from './quote';

/** One person found (or added) for one job, with the proof for it. */
export interface FoundContact {
  name: string;
  nameKey: string;
  title: string | null;
  email: string | null;
  roleKind: ContactRoleKind;
  /** USER_ADDED for people you add, so they start as kept. */
  source: ContactSource;
  url: string;
  quote: string;
  quoteMatched: boolean;
  byAi?: boolean;
  /** How the email is known: printed on the page, or typed by you. */
  emailState?: EmailState;
}

type Tx = Prisma.TransactionClient;

/**
 * The key that blocks a person after "do not contact me": the email when there is one, else
 * the name at this company. Only this hash is kept, never the name or address.
 */
export function suppressionKeys(
  found: { email: string | null; nameKey: string },
  companyId: number,
) {
  const keys = [`name:${found.nameKey}|company:${companyId}`];
  if (found.email) keys.push(`email:${found.email.toLowerCase()}`);
  return keys.map((key) => createHash('sha256').update(key).digest('hex'));
}

/**
 * Saves contacts so that running a search again never makes a second copy:
 * - the same email address within your contacts is the same person (merged);
 * - the same name already linked to this job is the same mention (reused);
 * - the same name anywhere else is NOT merged: it is shown as "possibly the same person".
 * Proof is saved once per page and quote; reading it again only moves its date.
 */
@Injectable()
export class ContactStore {
  constructor(private readonly prisma: PrismaService) {}

  /** True when you asked never to see this person again. */
  async suppressed(userId: number, companyId: number, found: FoundContact): Promise<boolean> {
    const count = await this.prisma.contactSuppression.count({
      where: { userId, keyHash: { in: suppressionKeys(found, companyId) } },
    });
    return count > 0;
  }

  /** Saves one person for one job. Returns their id, or null when they are suppressed. */
  async save(
    userId: number,
    jobId: string,
    companyId: number,
    found: FoundContact,
  ): Promise<number | null> {
    if (await this.suppressed(userId, companyId, found)) return null;
    try {
      return await this.prisma.$transaction((tx) =>
        this.saveIn(tx, userId, jobId, companyId, found),
      );
    } catch (error) {
      // Two jobs found the same new address at once: the other one saved it first. Once more
      // finds that contact and adds to it.
      if ((error as { code?: string }).code !== 'P2002') throw error;
      return this.prisma.$transaction((tx) => this.saveIn(tx, userId, jobId, companyId, found));
    }
  }

  private async saveIn(
    tx: Tx,
    userId: number,
    jobId: string,
    companyId: number,
    found: FoundContact,
  ): Promise<number> {
    const now = new Date();
    const email = found.email?.toLowerCase() ?? null;
    const existing = await this.findSame(tx, userId, jobId, found.nameKey, email);
    const contact = existing
      ? await tx.contact.update({
          where: { id: existing.id },
          data: {
            // Fill in what was missing; never overwrite what is there.
            title: existing.title ?? found.title,
            email: existing.email ?? email,
            companyId: existing.companyId ?? companyId,
            lastActivityAt: now,
          },
          select: { id: true },
        })
      : await tx.contact.create({
          data: {
            userId,
            companyId,
            name: found.name,
            nameKey: found.nameKey,
            title: found.title,
            email,
            lastActivityAt: now,
          },
          select: { id: true },
        });

    await this.link(tx, userId, jobId, contact.id, found);
    await tx.contactEvidence.upsert({
      where: {
        contactId_source_url_quoteHash: {
          contactId: contact.id,
          source: found.source,
          url: found.url,
          quoteHash: quoteHash(found.quote),
        },
      },
      create: {
        contactId: contact.id,
        jobId,
        source: found.source,
        url: found.url,
        quote: found.quote,
        quoteHash: quoteHash(found.quote),
        quoteMatched: found.quoteMatched,
        byAi: found.byAi ?? false,
        readAt: now,
      },
      update: { readAt: now },
    });
    if (email && found.emailState) {
      await tx.contactEmailCheck.upsert({
        where: {
          contactId_state_url: { contactId: contact.id, state: found.emailState, url: found.url },
        },
        create: {
          contactId: contact.id,
          state: found.emailState,
          source: found.source,
          url: found.url,
          checkedAt: now,
        },
        update: { checkedAt: now },
      });
    }
    return contact.id;
  }

  /** The contact this find belongs to: same email, or the same name already on this job. */
  private async findSame(tx: Tx, userId: number, jobId: string, key: string, email: string | null) {
    const select = { id: true, title: true, email: true, companyId: true } as const;
    if (email) {
      const byEmail = await tx.contact.findUnique({
        where: { userId_email: { userId, email } },
        select,
      });
      if (byEmail) return byEmail;
    }
    const onJob = await tx.contact.findFirst({
      where: { userId, nameKey: key, jobs: { some: { jobId } } },
      select,
      orderBy: { id: 'asc' },
    });
    // A different address on the same name is a different person: don't reuse.
    if (onJob && email && onJob.email && onJob.email !== email) return null;
    return onJob;
  }

  /** Links the contact to the job. A better role found later wins; your Keep choice stays. */
  private async link(
    tx: Tx,
    userId: number,
    jobId: string,
    contactId: number,
    found: FoundContact,
  ): Promise<void> {
    const current = await tx.contactJob.findUnique({
      where: { contactId_jobId: { contactId, jobId } },
      select: { roleKind: true },
    });
    if (!current) {
      await tx.contactJob.create({
        data: {
          contactId,
          jobId,
          userId,
          roleKind: found.roleKind,
          state: found.source === 'USER_ADDED' ? 'KEPT' : 'NEW',
        },
      });
    } else if (roleRank(found.roleKind) > roleRank(current.roleKind)) {
      await tx.contactJob.update({
        where: { contactId_jobId: { contactId, jobId } },
        data: { roleKind: found.roleKind },
      });
    }
  }

  /** Records one check of a contact's email (the mail-server lookup), once per state and source. */
  async addEmailCheck(contactId: number, state: EmailState, url: string): Promise<void> {
    const now = new Date();
    await this.prisma.contactEmailCheck.upsert({
      where: { contactId_state_url: { contactId, state, url } },
      create: { contactId, state, url, checkedAt: now },
      update: { checkedAt: now },
    });
  }
}
