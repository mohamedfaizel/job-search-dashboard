import {
  BadRequestException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ApiKeysService } from '../api-keys/api-keys.service';
import type { ApiErrorCode } from '../common/api-error';
import { apiError } from '../common/api-error';
import { listedFor } from '../jobs/listed-for';
import { PrismaService } from '../prisma/prisma.service';
import { ANY_COMPANY, BlockKeys } from './block-keys.service';
import type { BraveProblem, WebPerson } from './brave.client';
import { BraveClient, BraveError } from './brave.client';
import { roleRank } from './indicators';
import type { LinkedInSearchModel } from './people.model';
import { PeopleService } from './people.service';
import { UsageService } from './usage.service';

/** Each Brave problem as an error code the web and phone translate. */
const PROBLEM_ERRORS: Record<BraveProblem, { code: ApiErrorCode; message: string }> = {
  KEY_INVALID: { code: 'BRAVE_KEY_REJECTED', message: 'Brave does not accept your key' },
  NO_CREDITS: { code: 'BRAVE_NO_CREDITS', message: 'Your Brave plan has no searches left' },
  BUSY: { code: 'BRAVE_BUSY', message: 'Brave is busy. Try again in a moment' },
  UNREACHABLE: { code: 'BRAVE_BUSY', message: 'Brave did not answer. Try again later' },
};

/**
 * "Find automatically" in the People tab: asks Brave, with the user's own key, for LinkedIn
 * profiles of recruiters and team leads at the job's company. Brave's terms forbid storing
 * search results, so nothing here is saved: the list goes straight to the screen. A person the
 * user ticks is saved through addContact, as a person they added, with the profile link.
 */
@Injectable()
export class LinkedInSearchService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly people: PeopleService,
    private readonly keys: ApiKeysService,
    private readonly brave: BraveClient,
    private readonly usage: UsageService,
    private readonly blockKeys: BlockKeys,
  ) {}

  /** Searches left today and the daily limit, for "Today: 3 / 10". */
  async left(userId: number): Promise<{ left: number; limit: number }> {
    await this.people.assertEnabled(userId);
    const left = await this.usage.left(userId, 'WEB_SEARCH');
    return { left, limit: this.usage.limit('WEB_SEARCH') };
  }

  async find(userId: number, jobId: string): Promise<LinkedInSearchModel> {
    await this.people.assertEnabled(userId);
    const job = await this.prisma.job.findFirst({
      where: { id: jobId, ...listedFor(userId) },
      select: { companyId: true, company: { select: { name: true } } },
    });
    if (!job) {
      throw apiError(NotFoundException, 'JOB_NOT_FOUND', `Job ${jobId} not found`, { id: jobId });
    }
    const key = await this.keys.secret(userId, 'BRAVE');
    if (!key) {
      throw apiError(BadRequestException, 'BRAVE_KEY_MISSING', 'Add a Brave key in Settings first');
    }
    const limit = this.usage.limit('WEB_SEARCH');
    // Counted when it starts, like the other People limits, so a failed call still counts.
    const left = await this.usage.take(userId, 'WEB_SEARCH');
    if (left === null) {
      throw apiError(
        BadRequestException,
        'WEB_SEARCH_DAILY_LIMIT',
        `You used all ${limit} automatic searches today`,
        { limit },
      );
    }
    let found: WebPerson[];
    try {
      found = await this.brave.linkedInPeople(key, job.company.name);
    } catch (error) {
      if (!(error instanceof BraveError)) throw error;
      const { code, message } = PROBLEM_ERRORS[error.problem];
      const Exception =
        error.problem === 'KEY_INVALID' || error.problem === 'NO_CREDITS'
          ? BadRequestException
          : ServiceUnavailableException;
      throw apiError(Exception, code, message);
    }
    const people = await this.withoutKnown(userId, jobId, job.companyId, found);
    // The most relevant role first, as in the People list.
    people.sort((a, b) => roleRank(b.roleKind) - roleRank(a.roleKind));
    return {
      people: people.map(({ name, title, url, roleKind }) => ({ name, title, url, roleKind })),
      left,
      limit,
    };
  }

  /** Leaves out people already on this job and people on the "do not contact" list. */
  private async withoutKnown(
    userId: number,
    jobId: string,
    companyId: number,
    found: WebPerson[],
  ): Promise<WebPerson[]> {
    if (found.length === 0) return [];
    const onJob = await this.prisma.contactJob.findMany({
      where: { userId, jobId },
      select: { contact: { select: { nameKey: true } } },
    });
    const known = new Set(onJob.map((l) => l.contact.nameKey));
    const fresh = found.filter((p) => !known.has(p.nameKey));
    const withHashes = fresh.map((person) => ({
      person,
      hashes: this.blockKeys.forLookup({ email: null, nameKey: person.nameKey }, [
        companyId,
        ANY_COMPANY,
      ]),
    }));
    const blocked = new Set(
      (
        await this.prisma.contactSuppression.findMany({
          where: { userId, keyHash: { in: withHashes.flatMap((w) => w.hashes) } },
          select: { keyHash: true },
        })
      ).map((row) => row.keyHash),
    );
    return withHashes
      .filter((w) => !w.hashes.some((hash) => blocked.has(hash)))
      .map((w) => w.person);
  }
}
