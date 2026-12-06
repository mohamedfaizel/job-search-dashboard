import { Injectable } from '@nestjs/common';
import { ApiKeysService } from '../api-keys/api-keys.service';
import type { Prisma } from '../generated/prisma/client';
import { siteOrigin } from './company-pages';
import type { SearchedPage } from './company-site.service';
import { ContactStore } from './contact-store.service';
import type { HunterContact } from './hunter.client';
import { HunterClient, HunterError } from './hunter.client';
import { UsageService } from './usage.service';

/** What a search keeps on its background job, so a second attempt never pays Hunter twice. */
interface Saved {
  hunter?: HunterContact[];
}

export interface HunterRun {
  userId: number;
  jobId: string;
  companyId: number;
  companyName: string;
  /** The website the search read, or '' when none is known: then Hunter looks by name. */
  website: string;
  /** What an earlier attempt of this job already got from Hunter. */
  checkpoint: Prisma.JsonValue | null;
  /** Saves Hunter's answer on the job before anything else, so a retry reuses it. */
  save: (checkpoint: Prisma.InputJsonValue) => Promise<boolean>;
}

/**
 * The optional paid step: Hunter.io, with the user's own key only. Nothing happens without a
 * key; the owner's key is never used for anyone. At most PEOPLE_PROVIDER_DAILY_LIMIT searches a
 * day per user. Hunter's answer is checkpointed on the job right after the call, so a retry
 * after a crash reads it from there. A crash between Hunter's answer and that save can still
 * repeat one search (one credit at most).
 */
@Injectable()
export class HunterPeople {
  constructor(
    private readonly keys: ApiKeysService,
    private readonly client: HunterClient,
    private readonly store: ContactStore,
    private readonly usage: UsageService,
  ) {}

  async search(run: HunterRun): Promise<{ page: SearchedPage | null; contactIds: number[] }> {
    const key = await this.keys.secret(run.userId, 'HUNTER');
    if (!key) return { page: null, contactIds: [] };
    const origin = siteOrigin(run.website);
    const domain = origin ? new URL(origin).hostname.replace(/^www\./, '') : null;
    const url = `https://hunter.io/search/${encodeURIComponent(domain ?? run.companyName)}`;
    const skipped = (why: string) => ({
      page: { source: 'HUNTER', url, found: 0, skipped: why },
      contactIds: [],
    });

    let found = (run.checkpoint as Saved | null)?.hunter;
    if (!found) {
      if ((await this.usage.take(run.userId, 'PROVIDER')) === null) return skipped('DAILY_LIMIT');
      try {
        found = await this.client.domainSearch(
          key,
          domain ? { domain } : { company: run.companyName },
        );
      } catch (error) {
        if (error instanceof HunterError) return skipped(error.problem);
        throw error;
      }
      await run.save({ hunter: found } as unknown as Prisma.InputJsonValue);
    }

    const contactIds: number[] = [];
    for (const person of found) {
      const id = await this.store.save(run.userId, run.jobId, run.companyId, {
        ...person,
        source: 'HUNTER',
      });
      if (id !== null) contactIds.push(id);
    }
    return { page: { source: 'HUNTER', url, found: contactIds.length }, contactIds };
  }
}
