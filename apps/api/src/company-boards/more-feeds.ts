import { plainText } from '../arbeitsagentur/arbeitsagentur.mapper';
import { employmentTypeOf } from './board-feeds';
import type {
  BoardEmploymentType,
  BoardPosting,
  RecruiteeFeed,
  SmartRecruitersDetail,
  SmartRecruitersPosting,
} from './company-boards.types';

// Personio, SmartRecruiters and Recruitee: hiring tools many German companies use.

const date = (value: string | undefined): Date | null => {
  if (!value) return null;
  // Recruitee writes "2026-11-18 11:13:07 UTC".
  const parsed = new Date(value.replace(/^(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d) UTC$/, '$1T$2Z'));
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const looksRemote = (text: string | null | undefined) => (text ? /remote/i.test(text) : false);

/** The text inside an XML element: CDATA kept as is, entities turned back into characters. */
function xmlText(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  const cdata = /^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/.exec(value);
  if (cdata) return cdata[1];
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .trim();
}

/** The first <tag>...</tag> directly in this piece of XML. */
const tag = (xml: string, name: string) =>
  xmlText(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(xml)?.[1]);

/** Every <tag>...</tag> in this piece of XML. */
const tags = (xml: string, name: string) =>
  [...xml.matchAll(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`, 'g'))].map((m) => m[1] ?? '');

/** Personio says "permanent", "intern", "freelance"... and the hours apart, in "schedule". */
function personioType(employment?: string, schedule?: string): BoardEmploymentType | null {
  if (/intern|trainee|working_student/i.test(employment ?? '')) return 'internship';
  if (/freelance|temporary/i.test(employment ?? '')) return 'contract';
  if (schedule === 'part-time') return 'part-time';
  if (schedule === 'full-time') return 'full-time';
  return null;
}

/** Personio's public XML feed: https://{company}.jobs.personio.de/xml. */
export function fromPersonio(xml: string, slug: string): BoardPosting[] {
  return tags(xml, 'position').flatMap((position) => {
    const id = tag(position, 'id');
    const title = tag(position, 'name');
    if (!id || !title) return [];
    const office = tag(position, 'office') || null;
    const sections = tags(position, 'jobDescription').map((section) =>
      [tag(section, 'name'), plainText(tag(section, 'value'))].filter(Boolean).join('\n'),
    );
    return [
      {
        id,
        title,
        url: `https://${slug}.jobs.personio.de/job/${encodeURIComponent(id)}`,
        company: tag(position, 'subcompany') || null,
        location: office,
        remote: looksRemote(office) ? true : null,
        postedAt: date(tag(position, 'createdAt')),
        employmentType: personioType(tag(position, 'employmentType'), tag(position, 'schedule')),
        department: tag(position, 'department') || null,
        description: sections.filter(Boolean).join('\n\n') || null,
        raw: { id, title, office },
      },
    ];
  });
}

/** SmartRecruiters' list of postings: no text yet, see {@link withSmartRecruitersText}. */
export function fromSmartRecruiters(list: SmartRecruitersPosting[], slug: string): BoardPosting[] {
  return list.flatMap((job) => {
    if (!job.id || !job.name) return [];
    const where = job.location;
    const location =
      [where?.city, where?.country?.toUpperCase()].filter(Boolean).join(', ') ||
      where?.fullLocation ||
      null;
    return [
      {
        id: job.id,
        title: job.name,
        url: `https://jobs.smartrecruiters.com/${encodeURIComponent(job.company?.identifier ?? slug)}/${encodeURIComponent(job.id)}`,
        company: job.company?.name?.trim() || null,
        location,
        remote: where?.remote === true || looksRemote(location) ? true : (where?.remote ?? null),
        postedAt: date(job.releasedDate),
        employmentType: employmentTypeOf(job.typeOfEmployment?.label),
        department: job.department?.label ?? null,
        description: null,
        raw: job,
      },
    ];
  });
}

/** A SmartRecruiters posting with the text and address from its own page. */
export function withSmartRecruitersText(
  posting: BoardPosting,
  detail: SmartRecruitersDetail,
): BoardPosting {
  const sections = Object.values(detail.jobAd?.sections ?? {})
    .map((section) => [section?.title, plainText(section?.text)].filter(Boolean).join('\n'))
    .filter(Boolean);
  return {
    ...posting,
    url: detail.postingUrl || posting.url,
    description: sections.join('\n\n') || null,
  };
}

/** Recruitee's public careers feed: https://{company}.recruitee.com/api/offers/. */
export function fromRecruitee(feed: RecruiteeFeed): BoardPosting[] {
  return (feed.offers ?? []).flatMap((job) => {
    if (job.id === undefined || !job.title || !job.careers_url) return [];
    const location =
      [job.city, job.country].filter(Boolean).join(', ') || job.location?.trim() || null;
    const description = [plainText(job.description), plainText(job.requirements)]
      .filter(Boolean)
      .join('\n\n');
    return [
      {
        id: String(job.id),
        title: job.title,
        url: job.careers_url,
        company: job.company_name?.trim() || null,
        location,
        remote:
          job.remote === true || looksRemote(job.location)
            ? true
            : job.hybrid === true || job.on_site === true
              ? false
              : null,
        postedAt: date(job.published_at ?? job.created_at),
        employmentType: employmentTypeOf(job.employment_type_code?.replace(/_/g, ' ')),
        department: job.department ?? null,
        description: description || null,
        raw: { ...job, description: undefined, requirements: undefined },
      },
    ];
  });
}
