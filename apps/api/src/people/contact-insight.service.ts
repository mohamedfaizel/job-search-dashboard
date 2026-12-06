import { Injectable, NotFoundException } from '@nestjs/common';
import { apiError } from '../common/api-error';
import { PrismaService } from '../prisma/prisma.service';
import { contactInsight, sameNameWhy } from './contact-intelligence';
import { OutreachThreadService } from './outreach/outreach-thread.service';
import type { ContactDetailModel, ContactReasonModel, SameNameContactModel } from './people.model';
import {
  ContactReasonCode,
  FreshnessLevel,
  IndicatorLevel,
  RoleDetail,
  SameNameWhy,
  TeamMatch,
} from './people.model';
import { PeopleService } from './people.service';
import { ACTIVE_APPLICATION, keptUntil } from './retention';

/** The few contact fields "possibly the same person" compares. */
export interface SameNameSubject {
  id: number;
  nameKey: string;
  companyId: number | null;
  email: string | null;
  title: string | null;
}

/** What contactInsight returns, as GraphQL enum values. */
export function insightModel(insight: ReturnType<typeof contactInsight>) {
  return {
    roleDetail: RoleDetail[insight.roleDetail],
    teamMatch: TeamMatch[insight.teamMatch],
    roleRelevance: IndicatorLevel[insight.roleRelevance],
    evidenceConfidence: IndicatorLevel[insight.evidenceConfidence],
    freshness: FreshnessLevel[insight.freshness],
    freshnessDays: insight.freshnessDays,
    reasons: insight.reasons.map((r): ContactReasonModel => ({
      code: ContactReasonCode[r.code],
      evidenceId: r.evidenceId,
      team: r.team,
      days: r.days,
    })),
  };
}

/**
 * Phase 2.1 views of your contacts: one person across all your jobs, and which same-name
 * contacts might be the same person. Read only; only your own contacts are ever read.
 */
@Injectable()
export class ContactInsightService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly people: PeopleService,
    private readonly threads: OutreachThreadService,
  ) {}

  /**
   * For each contact, your other contacts with the same name that share a company, an email
   * domain or a title. Same name and nothing else is not shown. Pairs you marked "Keep separate"
   * are left out.
   */
  async sameNames(
    userId: number,
    subjects: SameNameSubject[],
  ): Promise<Map<number, SameNameContactModel[]>> {
    const result = new Map<number, SameNameContactModel[]>();
    if (subjects.length === 0) return result;
    const ids = subjects.map((s) => s.id);
    const [others, apart] = await Promise.all([
      this.prisma.contact.findMany({
        where: { userId, nameKey: { in: [...new Set(subjects.map((s) => s.nameKey))] } },
        select: {
          id: true,
          name: true,
          nameKey: true,
          title: true,
          email: true,
          companyId: true,
          company: { select: { name: true } },
        },
        orderBy: { id: 'asc' },
      }),
      // Pairs you said are different people ("Keep separate", L1).
      this.prisma.contactSeparate.findMany({
        where: { userId, OR: [{ contactId: { in: ids } }, { otherId: { in: ids } }] },
        select: { contactId: true, otherId: true },
      }),
    ]);
    const separate = new Set(apart.map((p) => `${p.contactId}:${p.otherId}`));
    for (const subject of subjects) {
      const list: SameNameContactModel[] = [];
      for (const other of others) {
        if (other.id === subject.id || other.nameKey !== subject.nameKey) continue;
        const pair = `${Math.min(other.id, subject.id)}:${Math.max(other.id, subject.id)}`;
        if (separate.has(pair)) continue;
        const why = sameNameWhy(subject, other);
        if (why.length === 0) continue;
        list.push({
          id: other.id,
          name: other.name,
          title: other.title,
          company: other.company?.name ?? null,
          why: why.map((w) => SameNameWhy[w]),
        });
      }
      result.set(subject.id, list);
    }
    return result;
  }

  /** One person: shared proof, and for each of your jobs their role, relevance and reasons. */
  async detail(userId: number, contactId: number, now = new Date()): Promise<ContactDetailModel> {
    await this.people.assertEnabled(userId);
    const contact = await this.prisma.contact.findFirst({
      where: { id: contactId, userId },
      include: {
        company: { select: { name: true } },
        evidence: { orderBy: { readAt: 'desc' } },
        emailChecks: { orderBy: { checkedAt: 'desc' } },
        jobs: {
          where: { userId },
          orderBy: { createdAt: 'desc' },
          include: {
            job: {
              select: {
                id: true,
                title: true,
                skills: true,
                description: true,
                company: { select: { name: true } },
              },
            },
          },
        },
      },
    });
    if (!contact) {
      throw apiError(NotFoundException, 'CONTACT_NOT_FOUND', 'This contact is not yours');
    }
    const jobIds = contact.jobs.map((link) => link.jobId);
    const [applications, sameNames, threads] = await Promise.all([
      this.prisma.application.findMany({
        where: { userId, jobId: { in: jobIds } },
        select: { jobId: true, status: true },
      }),
      this.sameNames(userId, [contact]),
      this.threads.summaries(userId, { contactId }),
    ]);
    const statusOf = new Map(applications.map((a) => [a.jobId, a.status]));
    const held = applications.some((a) => ACTIVE_APPLICATION.includes(a.status));

    const jobs = contact.jobs.map((link) => {
      const insight = insightModel(
        contactInsight(
          {
            name: contact.name,
            title: contact.title,
            roleKind: link.roleKind,
            roleKindByUser: link.roleKindByUser,
            evidence: contact.evidence,
            lastActivityAt: contact.lastActivityAt,
            job: link.job,
          },
          now,
        ),
      );
      const status = statusOf.get(link.jobId);
      return {
        jobId: link.jobId,
        jobTitle: link.job.title,
        company: link.job.company.name,
        roleKind: link.roleKind,
        roleKindByUser: link.roleKindByUser,
        roleDetail: insight.roleDetail,
        roleRelevance: insight.roleRelevance,
        teamMatch: insight.teamMatch,
        reasons: insight.reasons,
        state: link.state,
        applicationStatus: status && status !== 'NONE' ? status : null,
        sentAt: link.sentAt,
        threads: threads.get(`${contact.id}:${link.jobId}`) ?? [],
      };
    });
    // Confidence and freshness belong to the person, not to a job: the proof is shared.
    const shared = insightModel(
      contactInsight(
        {
          name: contact.name,
          title: contact.title,
          roleKind: 'OTHER',
          evidence: contact.evidence,
          lastActivityAt: contact.lastActivityAt,
          job: { id: '', title: '', skills: [], description: null },
        },
        now,
      ),
    );
    return {
      id: contact.id,
      name: contact.name,
      title: contact.title,
      email: contact.email,
      company: contact.company?.name ?? null,
      evidenceConfidence: shared.evidenceConfidence,
      freshness: shared.freshness,
      freshnessDays: shared.freshnessDays,
      evidence: contact.evidence,
      emailChecks: contact.emailChecks,
      jobs,
      sameNames: sameNames.get(contact.id) ?? [],
      keptUntil: keptUntil(contact.lastActivityAt, held),
    };
  }
}
