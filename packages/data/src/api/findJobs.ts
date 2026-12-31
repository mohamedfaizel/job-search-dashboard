import { allCountriesIn, countryName as countryLabel } from '../text/countries';
import type { SourceStatus } from './sourceStatus';
import { KEY_SOURCES } from './sourceStatus';
import type {
  ApiKey,
  EmploymentType,
  ImportSource,
  SavedSearch,
  SavedSearchInput,
  SyncJobsInput,
  SyncJobsResult,
} from './types';

/**
 * "Find jobs" on My Jobs, the same on the website and the phone: a job title, skills and a
 * country in one line, a few filters behind "Advanced", and every job board you can use. The job
 * boards that need no key always run; a board with your key runs too unless you switched it off.
 */
export interface FindForm {
  titles: string[];
  skills: string[];
  /** 2-letter country codes ("DE"). Empty: wherever the boards look. */
  countries: string[];
  /** A city in the country. Only used when exactly one country is picked. */
  city: string;
  /** Full time, part time…; empty means any. */
  jobTypes: EmploymentType[];
  /** Only remote jobs. */
  remote: boolean;
  minSalaryEur: number | null;
  /** Posted in the last so many days. */
  maxAgeDays: number;
  /** Skip jobs whose title has any of these words. */
  excludeTitles: string[];
  /** Languages the ad is written in (ISO 639-1, "en"). Empty means any language. */
  languages: string[];
}

/** Your very first search looks back a week, so you start with plenty of jobs. */
export const FIND_FIRST_DAYS = 7;
/** After that each search looks back three days: new jobs only. */
export const FIND_DAYS = 3;
/** Up to 100 jobs a board a search: 4 pages of 25. */
export const FIND_PAGE_SIZE = 25;
export const FIND_PAGES = 4;
/** The choices of "Posted", in days. */
export const FIND_DAY_STEPS = [1, 3, 7, 14, 30] as const;
/** The countries listed first in the Country menu; every other country follows, A to Z. */
export const FIND_TOP_COUNTRIES = ['DE', 'AT', 'CH', 'NL', 'GB', 'US'] as const;

/**
 * The Country menu of Find jobs: the common countries first, then every other country A to Z, in
 * your language. Typing keeps only the countries whose name (or 2-letter code) matches, plus the
 * ones you already ticked, so a tick never disappears.
 */
export function findCountries(
  locale: string,
  query: string,
  picked: readonly string[],
): { top: [string, string][]; rest: [string, string][] } {
  const q = query.trim().toLowerCase();
  const keep = ([code, label]: readonly [string, string]) =>
    q === '' ||
    picked.includes(code) ||
    label.toLowerCase().includes(q) ||
    code.toLowerCase() === q;
  const top = (FIND_TOP_COUNTRIES as readonly string[]).map(
    (code) => [code, countryLabel(code, locale)] as [string, string],
  );
  const rest = allCountriesIn(locale)
    .filter(([code]) => !(FIND_TOP_COUNTRIES as readonly string[]).includes(code))
    .map(([code, label]) => [code, label] as [string, string]);
  return { top: top.filter(keep), rest: rest.filter(keep) };
}

/** The boards that need no key. They always run, so the screens don't list them. */
const ALWAYS: readonly ImportSource[] = ['ARBEITSAGENTUR', 'ARBEITNOW'];

/**
 * The order a run's boards go in: those with a key first, so the main source is a keyed one.
 * The Jobs API comes first; where it has no jobs (not the US, Canada, the UK, Australia or
 * Germany) the server leaves it out and the next board leads.
 */
const MAIN_ORDER: readonly ImportSource[] = [
  'THEJOBSAPI',
  'JOBHUNTER',
  'JSEARCH',
  'ADZUNA',
  'ARBEITSAGENTUR',
  'COMPANY_BOARDS',
  'ARBEITNOW',
];

/** The boards that search by skills and pay. */
const SKILLED: readonly ImportSource[] = ['JOBHUNTER', 'THEJOBSAPI'];

/** JSearch and Adzuna look in one country a search. */
const ONE_COUNTRY: readonly ImportSource[] = ['JSEARCH', 'ADZUNA'];

/** A new, empty search: worldwide, posted in the last week on the first search, else 3 days. */
export function emptyFind(firstSearch: boolean): FindForm {
  return {
    titles: [],
    skills: [],
    countries: [],
    city: '',
    jobTypes: [],
    remote: false,
    minSalaryEur: null,
    maxAgeDays: firstSearch ? FIND_FIRST_DAYS : FIND_DAYS,
    excludeTitles: [],
    languages: [],
  };
}

/** The keyed boards: whether each can run, and whether you switched it off. */
export interface KeyedBoard {
  source: ImportSource;
  status: SourceStatus;
  /** Your own key, switched off on My Jobs. A lent key can't be switched off. */
  paused: boolean;
}

/** The Jobs API, JobsPipe, JSearch and Adzuna with what you can do with each right now. */
export function keyedBoards(
  status: (source: ImportSource) => SourceStatus,
  keys: readonly Pick<ApiKey, 'kind' | 'paused'>[],
): KeyedBoard[] {
  return KEY_SOURCES.map((source) => ({
    source,
    status: status(source),
    paused: keys.some((key) => key.kind === source && key.paused === true),
  }));
}

/** Every board "Find jobs" looks in: the no-key ones, then each keyed board that is on. */
export function findSources(boards: readonly KeyedBoard[]): ImportSource[] {
  const on = boards.filter((b) => b.status !== 'off' && !b.paused).map((b) => b.source);
  return orderSources([...ALWAYS, ...on]);
}

function orderSources(sources: readonly ImportSource[]): ImportSource[] {
  return MAIN_ORDER.filter((source) => sources.includes(source));
}

/**
 * The search as the API's input, by the same rules as the old Job Market: the no-key boards get
 * no salary (they look in Germany and nearby), JSearch and Adzuna one country, and
 * JSearch alone one page of 10 jobs. `boards` ("greenhouse:n26") adds the company career pages.
 */
export function findInput(
  form: FindForm,
  sources: readonly ImportSource[],
  boards: readonly string[] = [],
): SyncJobsInput {
  const picked = orderSources(boards.length ? [...sources, 'COMPANY_BOARDS'] : sources);
  const source = picked[0] ?? 'ARBEITSAGENTUR';
  const extraSources = picked.slice(1);
  // Pay only goes to boards that can search by it. Skills always go: the boards that can't
  // search by them keep only the jobs that name one (see the API's word-match).
  const free = !picked.some((s) => SKILLED.includes(s));
  const jsearchOnly = source === 'JSEARCH' && picked.length === 1;
  const city = form.countries.length === 1 ? form.city.trim() : '';
  const excludeTitles = form.excludeTitles.filter((word) => word.trim());
  return {
    ...(source === 'JOBHUNTER' ? {} : { source }),
    ...(extraSources.length ? { extraSources } : {}),
    ...(picked.includes('COMPANY_BOARDS') ? { boards: [...boards] } : {}),
    titles: form.titles,
    ...(form.skills.length ? { skills: form.skills } : {}),
    // Always the countries you picked: the API leaves out the boards that have no jobs there.
    ...(form.countries.length
      ? { countryCodes: form.countries }
      : free && picked.some((s) => ONE_COUNTRY.includes(s))
        ? { countryCodes: ['DE'] }
        : {}),
    ...(city ? { locations: [city] } : {}),
    ...(form.remote ? { remoteOnly: true } : {}),
    ...(excludeTitles.length ? { excludeTitles } : {}),
    ...(form.jobTypes.length ? { employmentTypes: form.jobTypes } : {}),
    // JobsPipe filters by language itself; the server keeps only matching ads from the rest.
    ...(form.languages.length ? { languages: form.languages } : {}),
    ...(form.minSalaryEur && !free ? { minSalaryEur: form.minSalaryEur } : {}),
    maxAgeDays: form.maxAgeDays,
    pageSize: jsearchOnly ? 10 : FIND_PAGE_SIZE,
    maxPages: jsearchOnly ? 1 : FIND_PAGES,
    onlyNew: true,
  };
}

/** The same, with a name, to save as one of My searches. */
export function findSavedInput(
  name: string,
  form: FindForm,
  sources: readonly ImportSource[],
  boards: readonly string[] = [],
): SavedSearchInput {
  return { name: name.trim(), ...findInput(form, sources, boards) };
}

/** A saved search back in the search line, to change it or run it again. */
export function savedSearchToFind(search: SavedSearch): { form: FindForm; boards: string[] } {
  return {
    form: {
      titles: search.titles,
      skills: search.skills,
      countries: search.countryCodes,
      city: search.locations[0] ?? '',
      jobTypes: search.employmentTypes,
      remote: search.remoteOnly,
      minSalaryEur: search.minSalaryEur,
      maxAgeDays: search.maxAgeDays,
      excludeTitles: search.excludeTitles,
      languages: search.languages,
    },
    boards: search.boards,
  };
}

/** What still stops a search: it needs at least one job title. */
export function findProblem(form: FindForm): 'titles' | null {
  return form.titles.some((title) => title.trim()) ? null : 'titles';
}

/** The API's warning when a no-key board was left out because of the countries you picked. */
export const NEARBY_ONLY_WARNING =
  'Searching without a key only covers Germany and nearby countries.';

/** The API's warning when The Jobs API was left out because of the countries you picked. */
export const THEJOBSAPI_ONLY_WARNING =
  'The Jobs API only covers the US, Canada, the UK, Australia and Germany, so it was skipped.';

/** The API's warning when JSearch looked in one country of several, or in Germany for none. */
export const JSEARCH_ONE_COUNTRY_WARNING =
  'JSearch looks in one country a search: the first one you picked, or Germany if you picked none.';

/** The API's error code when no board you can use has jobs in the countries you picked. */
export const NO_BOARD_FOR_COUNTRY = 'NO_BOARD_FOR_COUNTRY';

/** The boards a search can go on with from where it stopped ("More jobs"). */
const CONTINUES: readonly ImportSource[] = ['THEJOBSAPI', 'JOBHUNTER', 'JSEARCH', 'ARBEITSAGENTUR'];

/**
 * The board "More jobs" goes on with after a search: the first one that had more jobs than one
 * search fetches. Null when every board gave all it had.
 */
export function moreSource(result: SyncJobsResult, last: SyncJobsInput): ImportSource | null {
  if (result.bySource?.length) {
    return (
      result.bySource.find((count) => count.hasMore && CONTINUES.includes(count.source))?.source ??
      null
    );
  }
  const source = last.source ?? 'JOBHUNTER';
  return result.hasMore && CONTINUES.includes(source) ? source : null;
}

/** "More jobs": the same search on one board, from where the last one stopped. */
export function moreInput(last: SyncJobsInput, source: ImportSource): SyncJobsInput {
  const search = { ...last, source, resume: true };
  delete search.extraSources;
  delete search.boards;
  return search;
}

/** How many jobs "More jobs" asks for: one search's worth on that board. */
export function moreCount(last: SyncJobsInput): number {
  return (last.pageSize ?? FIND_PAGE_SIZE) * (last.maxPages ?? FIND_PAGES);
}

/** Every board "Get more jobs" goes on with: the ones that had more than one search fetches. */
export function moreSources(result: SyncJobsResult, last: SyncJobsInput): ImportSource[] {
  if (result.bySource?.length) {
    return result.bySource
      .filter((count) => count.hasMore && CONTINUES.includes(count.source))
      .map((count) => count.source);
  }
  const one = moreSource(result, last);
  return one ? [one] : [];
}

/**
 * A board left out because you have no key for it. The result alert doesn't list it: you chose
 * not to use that board. An expired key or used-up credits is listed, with a link to fix it.
 */
export function noKeySkip(code: string | null): boolean {
  return code !== null && /(_KEY_MISSING|_TOKEN_MISSING|^NO_KEY)$/.test(code);
}

/** A skip you fix on the API keys page (a refused key, no credits left, a limit reached). */
export function keySkip(code: string | null): boolean {
  return code !== null && !noKeySkip(code) && /KEY|TOKEN|CREDIT|LIMIT|QUOTA/.test(code);
}

/** One row of the result alert: a board and what it brought, or why it was skipped. */
export interface FindRow {
  source: ImportSource;
  created: number;
  skipped: string | null;
}

/** The result alert's rows: each board that ran, or that has a key problem to fix. */
export function findRows(result: SyncJobsResult, last: SyncJobsInput | null): FindRow[] {
  if (result.bySource?.length) {
    return result.bySource
      .filter((count) => !noKeySkip(count.skipped))
      .map(({ source, created, skipped }) => ({ source, created, skipped }));
  }
  return [{ source: last?.source ?? 'JOBHUNTER', created: result.created, skipped: null }];
}

/**
 * Adds what "Get more jobs" brought on one board to the result the alert shows, so the alert
 * keeps one total and one row per board.
 */
export function addMore(
  shown: SyncJobsResult,
  source: ImportSource,
  more: SyncJobsResult,
): SyncJobsResult {
  const bySource = shown.bySource?.length
    ? shown.bySource.map((count) =>
        count.source === source
          ? {
              ...count,
              fetched: count.fetched + more.fetched,
              created: count.created + more.created,
              merged: count.merged + (more.merged ?? 0),
              hasMore: more.hasMore,
            }
          : count,
      )
    : shown.bySource;
  return {
    ...shown,
    fetched: shown.fetched + more.fetched,
    created: shown.created + more.created,
    merged: (shown.merged ?? 0) + (more.merged ?? 0),
    hasMore: bySource?.length ? bySource.some((count) => count.hasMore) : more.hasMore,
    warnings: [...new Set([...shown.warnings, ...more.warnings])],
    bySource,
  };
}
