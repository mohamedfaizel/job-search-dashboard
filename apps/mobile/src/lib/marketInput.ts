import type { ImportSource, SavedSearchInput, SyncJobsInput } from '@jobsearch/data';
import { KEY_SOURCES, NO_KEY_SOURCES } from '@jobsearch/data';

/** What the phone's Job Market form holds. */
export interface MarketForm {
  titles: string[];
  skills: string[];
  /** The country to look in, as a 2-letter code ("DE"), like the website's Country box. */
  country: string;
  /** Optional cities inside it, e.g. "Berlin". */
  locations: string[];
  sources: ImportSource[];
  /** Company career pages, e.g. "greenhouse:n26", when Company career pages is ticked. */
  boards: string[];
  maxAgeDays: number;
}

export const DEFAULT_MARKET: MarketForm = {
  titles: [],
  skills: [],
  country: 'DE',
  locations: [],
  sources: ['ARBEITSAGENTUR', 'ARBEITNOW'],
  boards: [],
  maxAgeDays: 7,
};

/** Posted within so many days: the same steps as the website's form. */
export const AGE_STEPS = [1, 3, 7, 30] as const;

/** JSearch and Adzuna look in one country a search: Germany, like the website's default. */
const ONE_COUNTRY: readonly ImportSource[] = ['JSEARCH', 'ADZUNA'];

/**
 * The form as the API's search input, by the website's rules: sources with a key go first (the
 * main source), free sources get no skills, and JSearch alone reads one page of 10 jobs.
 */
export function marketInput(form: MarketForm): SyncJobsInput {
  const picked = [...KEY_SOURCES, ...NO_KEY_SOURCES].filter((s) => form.sources.includes(s));
  const source = picked[0] ?? 'ARBEITSAGENTUR';
  const extraSources = picked.slice(1);
  const free = !picked.includes('JOBHUNTER');
  const jsearchOnly = source === 'JSEARCH' && picked.length === 1;
  return {
    ...(source === 'JOBHUNTER' ? {} : { source }),
    ...(extraSources.length > 0 ? { extraSources } : {}),
    ...(picked.includes('COMPANY_BOARDS') ? { boards: form.boards } : {}),
    titles: form.titles,
    ...(form.skills.length > 0 && !free ? { skills: form.skills } : {}),
    // The website's rules: JobsPipe takes the country; free JSearch and Adzuna one country each.
    ...(!free && form.country ? { countryCodes: [form.country] } : {}),
    ...(free && picked.some((s) => ONE_COUNTRY.includes(s))
      ? { countryCodes: [form.country || 'DE'] }
      : {}),
    ...(form.locations.length > 0 ? { locations: form.locations } : {}),
    maxAgeDays: form.maxAgeDays,
    pageSize: jsearchOnly ? 10 : 25,
    maxPages: 1,
    onlyNew: true,
  };
}

/** The same, with a name, for Save search. */
export function marketSavedInput(name: string, form: MarketForm): SavedSearchInput {
  return { name: name.trim(), ...marketInput(form) };
}

/** What still stops a search: no title, no place to look, or no career page. */
export function marketProblem(form: MarketForm): 'titles' | 'sources' | 'boards' | null {
  if (form.titles.length === 0) return 'titles';
  if (form.sources.length === 0) return 'sources';
  if (form.sources.includes('COMPANY_BOARDS') && form.boards.length === 0) return 'boards';
  return null;
}
