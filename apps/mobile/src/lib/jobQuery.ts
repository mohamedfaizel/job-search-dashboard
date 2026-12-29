import type { JobFilterInput, JobSortInput, Workplace } from '@jobsearch/data';

/** The sort choices, the same columns the website's table sorts by. */
export const SORTS = ['newest', 'fit', 'title', 'city', 'salary'] as const;
export type SortKey = (typeof SORTS)[number];

const SORT_OF: Record<SortKey, JobSortInput> = {
  newest: { field: 'POSTED_AT', direction: 'DESC' },
  fit: { field: 'FIT', direction: 'DESC' },
  title: { field: 'TITLE', direction: 'ASC' },
  city: { field: 'CITY', direction: 'ASC' },
  salary: { field: 'SALARY', direction: 'DESC' },
};

/** Fit % at least: Any, then the website's steps. */
export const FIT_STEPS = [null, 50, 70, 80, 90] as const;
/** "Showing" jobs posted within so many days, or Any time: the same steps as Find jobs. */
export const POSTED_STEPS = [null, 1, 3, 7, 14, 30] as const;

/** What the Sort and Filters sheet picked. */
export interface JobQuery {
  sort: SortKey;
  minFit: number | null;
  postedDays: number | null;
  workplaces: Workplace[];
  /** Languages of the ad (ISO 639-1); empty = any. Find jobs sets them, like Showing. */
  languages: string[];
}

export const DEFAULT_QUERY: JobQuery = {
  sort: 'newest',
  minFit: null,
  postedDays: null,
  workplaces: [],
  languages: [],
};

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

/** The API's sort for a choice. */
export const sortFor = (query: JobQuery): JobSortInput => SORT_OF[query.sort];

/**
 * Adds the sheet's filters to the list's filter. "Posted within" counts from the start of this
 * hour, like the website, so the query stays the same (and cached) for an hour.
 */
export function withQuery(filter: JobFilterInput, query: JobQuery, now = Date.now()) {
  const next: JobFilterInput = { ...filter };
  if (query.minFit !== null) next.minFit = query.minFit;
  if (query.workplaces.length > 0) next.workplaces = query.workplaces;
  if (query.languages.length > 0) next.languages = query.languages;
  if (query.postedDays !== null) {
    const hour = Math.floor(now / HOUR_MS) * HOUR_MS;
    next.postedAfter = new Date(hour - query.postedDays * DAY_MS).toISOString();
  }
  return next;
}

/**
 * How many filters are on: the number on the Filters button. Sorting is not a filter, and
 * neither are "Showing" and "Language", which have their own chips above the list.
 */
export function countFilters(query: JobQuery): number {
  return (query.minFit === null ? 0 : 1) + query.workplaces.length;
}
