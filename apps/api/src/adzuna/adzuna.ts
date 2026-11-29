import { plainText } from '../arbeitsagentur/arbeitsagentur.mapper';
import type { BoardEmploymentType, BoardPosting } from '../company-boards/company-boards.types';

/** The countries Adzuna has job ads for, by the code it uses in its address. */
export const ADZUNA_COUNTRIES = [
  'at',
  'au',
  'be',
  'br',
  'ca',
  'ch',
  'de',
  'es',
  'fr',
  'gb',
  'in',
  'it',
  'mx',
  'nl',
  'nz',
  'pl',
  'sg',
  'us',
  'za',
] as const;

/** One page of Adzuna search results. Titles and texts mark the words found with <strong>. */
export interface AdzunaPage {
  count?: number;
  results?: {
    id?: string | number;
    title?: string;
    description?: string;
    redirect_url?: string;
    created?: string;
    company?: { display_name?: string };
    location?: { display_name?: string; area?: string[] };
    contract_time?: string;
    contract_type?: string;
    category?: { label?: string };
  }[];
}

/** Adzuna's App ID and key are saved together as "appId:key". */
export function splitAdzunaKey(secret: string): { appId: string; appKey: string } | null {
  const [appId, appKey, ...rest] = secret.split(':');
  return appId && appKey && rest.length === 0 ? { appId, appKey } : null;
}

function typeOf(time?: string, type?: string): BoardEmploymentType | null {
  if (type === 'contract') return 'contract';
  if (time === 'part_time') return 'part-time';
  if (time === 'full_time') return 'full-time';
  return null;
}

/** Adzuna's ads in the shape the career pages use, so the same filters and mapper apply. */
export function fromAdzuna(page: AdzunaPage): BoardPosting[] {
  return (page.results ?? []).flatMap((job) => {
    const title = plainText(job.title);
    if (job.id === undefined || !title || !job.redirect_url) return [];
    const area = job.location?.area ?? [];
    const location =
      job.location?.display_name?.trim() || area.slice(1).reverse().join(', ') || null;
    const posted = job.created ? new Date(job.created) : null;
    return [
      {
        id: String(job.id),
        title,
        url: job.redirect_url,
        company: job.company?.display_name?.trim() || null,
        location,
        remote: /remote|home.?office/i.test(`${title} ${location ?? ''}`) ? true : null,
        postedAt: posted && !Number.isNaN(posted.getTime()) ? posted : null,
        employmentType: typeOf(job.contract_time, job.contract_type),
        department: job.category?.label ?? null,
        // Adzuna sends the first lines of the ad only; the full text is on its page.
        description: plainText(job.description),
        raw: job,
      },
    ];
  });
}
