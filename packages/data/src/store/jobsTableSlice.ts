import type { PayloadAction } from '@reduxjs/toolkit';
import { createSlice } from '@reduxjs/toolkit';
import type { JobFilterInput, JobSortField, JobSortInput, JobsPageArgs } from '../api/types';

/** The filters that hold a list of values (one per column filter). */
export type ListFilterKey = {
  [K in keyof JobFilterInput]-?: NonNullable<JobFilterInput[K]> extends string[] ? K : never;
}[keyof JobFilterInput];

/**
 * What the user has chosen in the table: search, column filters, sort and page.
 * It lives in Redux so any part of the page can read or change it.
 */
export interface JobsTableState {
  search: string;
  filters: Partial<Record<ListFilterKey, string[]>>;
  sort: JobSortInput | null;
  page: number;
  pageSize: number;
  /** Show only the jobs you hid, instead of leaving them out. */
  showHidden: boolean;
  /** Show only the jobs your skip rules held back (the Skipped filter). */
  showSkipped: boolean;
  /** Only jobs posted in the last this-many days ("Posted" quick filter); null for any time. */
  postedWithinDays: number | null;
  /** Only jobs with at least this Fit % ("Fit ≥ 70%" quick filter); null for any. */
  minFit: number | null;
  /** Jobs imported after this are New on this visit; null on a first visit or while loading. */
  newSince: string | null;
  /** Show only the New jobs (the New chip). */
  newOnly: boolean;
  /** Show only the jobs in your Apply queue (the Apply queue chip). */
  queueOnly: boolean;
  /** Columns you switched on or off yourself (column id → shown). The rest follow the defaults. */
  columns: Record<string, boolean>;
  /** True once your saved filters and sort are back (or there were none), so the table can load. */
  restored: boolean;
}

/** The table opens with the jobs posted in the last 3 days. "Any time" is your own choice. */
export const DEFAULT_POSTED_DAYS = 3;

/** The table opens with the newest postings first. */
export const DEFAULT_SORT: JobSortInput = { field: 'POSTED_AT', direction: 'DESC' };

export const initialJobsTableState: JobsTableState = {
  search: '',
  filters: {},
  sort: DEFAULT_SORT,
  page: 1,
  pageSize: 25,
  showHidden: false,
  showSkipped: false,
  postedWithinDays: DEFAULT_POSTED_DAYS,
  minFit: null,
  newSince: null,
  newOnly: false,
  queueOnly: false,
  columns: {},
  restored: false,
};

export const jobsTableSlice = createSlice({
  name: 'jobsTable',
  initialState: initialJobsTableState,
  reducers: {
    setSearch(state, action: PayloadAction<string>) {
      state.search = action.payload;
      state.page = 1;
    },
    toggleFilterValue(state, action: PayloadAction<{ key: ListFilterKey; value: string }>) {
      const { key, value } = action.payload;
      const current = state.filters[key] ?? [];
      const next = current.includes(value)
        ? current.filter((v) => v !== value)
        : [...current, value];
      if (next.length) state.filters[key] = next;
      else Reflect.deleteProperty(state.filters, key);
      state.page = 1;
    },
    /** Replaces a filter's values in one go, e.g. when a dashboard card picks a status. */
    setFilterValues(state, action: PayloadAction<{ key: ListFilterKey; values: string[] }>) {
      const { key, values } = action.payload;
      if (values.length) state.filters[key] = values;
      else Reflect.deleteProperty(state.filters, key);
      state.page = 1;
    },
    clearFilter(state, action: PayloadAction<ListFilterKey>) {
      Reflect.deleteProperty(state.filters, action.payload);
      state.page = 1;
    },
    clearAll(state) {
      state.search = '';
      state.filters = {};
      state.postedWithinDays = DEFAULT_POSTED_DAYS;
      state.minFit = null;
      state.newOnly = false;
      state.queueOnly = false;
      state.page = 1;
    },
    setPostedWithinDays(state, action: PayloadAction<number | null>) {
      state.postedWithinDays = action.payload;
      state.page = 1;
    },
    setNewSince(state, action: PayloadAction<string | null>) {
      state.newSince = action.payload;
    },
    setNewOnly(state, action: PayloadAction<boolean>) {
      state.newOnly = action.payload;
      state.page = 1;
    },
    setQueueOnly(state, action: PayloadAction<boolean>) {
      state.queueOnly = action.payload;
      state.page = 1;
    },
    setMinFit(state, action: PayloadAction<number | null>) {
      state.minFit = action.payload;
      state.page = 1;
    },
    /**
     * Clicking a column header cycles: ascending → descending → off. Fit and Posted start with
     * descending, because the best match and the newest posting first are what you want.
     */
    cycleSort(state, action: PayloadAction<JobSortField>) {
      const field = action.payload;
      const [first, second] =
        field === 'FIT' || field === 'POSTED_AT'
          ? (['DESC', 'ASC'] as const)
          : (['ASC', 'DESC'] as const);
      if (state.sort?.field !== field) state.sort = { field, direction: first };
      else if (state.sort.direction === first) state.sort = { field, direction: second };
      else state.sort = null;
      state.page = 1;
    },
    setShowHidden(state, action: PayloadAction<boolean>) {
      state.showHidden = action.payload;
      if (action.payload) state.showSkipped = false;
      state.page = 1;
    },
    /** The Skipped filter: only the jobs your rules held back. It and Hidden never show together. */
    setShowSkipped(state, action: PayloadAction<boolean>) {
      state.showSkipped = action.payload;
      if (action.payload) state.showHidden = false;
      state.page = 1;
    },
    /** Puts back what you saved last time (see `parseSavedSettings`). */
    applySavedSettings(state, action: PayloadAction<SavedTableSettings | null>) {
      const saved = action.payload;
      if (saved) {
        state.filters = saved.filters;
        state.sort = saved.sort;
        state.postedWithinDays = saved.postedWithinDays;
        state.minFit = saved.minFit;
        state.pageSize = saved.pageSize;
        state.columns = saved.columns;
        state.page = 1;
      }
      state.restored = true;
    },
    /** Switches columns on or off (the Columns menu). */
    setColumnChoices(state, action: PayloadAction<Record<string, boolean>>) {
      state.columns = action.payload;
    },
    setPage(state, action: PayloadAction<number>) {
      state.page = Math.max(1, action.payload);
    },
    setPageSize(state, action: PayloadAction<number>) {
      state.pageSize = action.payload;
      state.page = 1;
    },
  },
});

export const {
  setSearch,
  toggleFilterValue,
  setFilterValues,
  clearFilter,
  clearAll,
  cycleSort,
  applySavedSettings,
  setColumnChoices,
  setPage,
  setPageSize,
  setShowHidden,
  setShowSkipped,
  setPostedWithinDays,
  setMinFit,
  setNewSince,
  setNewOnly,
  setQueueOnly,
} = jobsTableSlice.actions;

const HOUR_MS = 60 * 60 * 1000;

/** What is remembered between visits: your filters and sort, not the page, search or Hidden view. */
export interface SavedTableSettings {
  filters: JobsTableState['filters'];
  sort: JobSortInput | null;
  postedWithinDays: number | null;
  minFit: number | null;
  pageSize: number;
  columns: Record<string, boolean>;
}

const LIST_FILTER_KEYS = [
  'companies',
  'seniorities',
  'jobFunctions',
  'skills',
  'cities',
  'countryCodes',
  'languages',
  'providers',
  'industries',
  'workplaces',
  'visas',
  'applicationStatuses',
] as const satisfies readonly ListFilterKey[];

const SORT_FIELDS = [
  'POSTED_AT',
  'TITLE',
  'COMPANY',
  'SENIORITY',
  'CITY',
  'SALARY',
  'WORKPLACE',
  'FIT',
] as const satisfies readonly JobSortField[];

/** The text saved for the next visit. */
export function toSavedSettings(state: JobsTableState): string {
  // "postedDays" replaced "postedWithinDays" when 3 days became the default: 0 means "any time",
  // so a choice you made is kept, and old saves (which had null) get the new default.
  const { postedWithinDays, ...rest } = {
    filters: state.filters,
    sort: state.sort,
    postedWithinDays: state.postedWithinDays,
    minFit: state.minFit,
    pageSize: state.pageSize,
    columns: state.columns,
  } satisfies SavedTableSettings;
  return JSON.stringify({ ...rest, postedDays: postedWithinDays ?? 0 });
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const numberIn = (value: unknown, min: number, max: number): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
    ? value
    : null;

/** The saved "Posted" choice: 0 is "any time"; nothing saved yet is the 3-day default. */
function parsePostedDays(raw: Record<string, unknown>): number | null {
  if (raw['postedDays'] === 0) return null;
  return (
    numberIn(raw['postedDays'], 1, 3650) ??
    numberIn(raw['postedWithinDays'], 1, 3650) ??
    DEFAULT_POSTED_DAYS
  );
}

/**
 * Reads the saved text back, keeping only what is valid today: a column or sort that was
 * renamed since, or text someone edited by hand, is dropped instead of breaking the table.
 * Null when there is nothing usable, so the table keeps its defaults.
 */
export function parseSavedSettings(text: string | null): SavedTableSettings | null {
  if (!text) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(raw)) return null;

  const filters: SavedTableSettings['filters'] = {};
  if (isRecord(raw['filters'])) {
    for (const key of LIST_FILTER_KEYS) {
      const values = raw['filters'][key];
      if (Array.isArray(values)) {
        const strings = values.filter((v): v is string => typeof v === 'string');
        if (strings.length) filters[key] = strings;
      }
    }
  }

  const rawSort = raw['sort'];
  let sort: JobSortInput | null = DEFAULT_SORT;
  if (rawSort === null) sort = null;
  else if (
    isRecord(rawSort) &&
    SORT_FIELDS.some((f) => f === rawSort['field']) &&
    (rawSort['direction'] === 'ASC' || rawSort['direction'] === 'DESC')
  ) {
    sort = { field: rawSort['field'] as JobSortField, direction: rawSort['direction'] };
  }

  return {
    filters,
    sort,
    postedWithinDays: parsePostedDays(raw),
    minFit: numberIn(raw['minFit'], 0, 100),
    pageSize: numberIn(raw['pageSize'], 1, 500) ?? initialJobsTableState.pageSize,
    columns: isRecord(raw['columns'])
      ? Object.fromEntries(
          Object.entries(raw['columns']).filter(
            (entry): entry is [string, boolean] => typeof entry[1] === 'boolean',
          ),
        )
      : {},
  };
}

/** Converts table state into the arguments for the jobsPage GraphQL query. */
export function toJobsPageArgs(state: JobsTableState): JobsPageArgs {
  const filter: JobFilterInput = {};
  const search = state.search.trim();
  if (search) filter.search = search;
  Object.assign(filter, state.filters);
  if (state.showSkipped) filter.skipped = true;
  else if (state.showHidden) filter.hidden = true;
  else {
    // The table is for jobs still to act on: expired postings never show, and jobs you applied
    // to only show when you pick a status card (Applied, Interviewing, ...).
    filter.hideExpired = true;
    if (!filter.applicationStatuses?.length) filter.hideApplied = true;
  }
  if (state.minFit !== null) filter.minFit = state.minFit;
  if (state.newOnly && state.newSince) filter.createdAfter = state.newSince;
  if (state.queueOnly) filter.inApplyQueue = true;
  // Hidden and Skipped list everything you put away, however old.
  const listView = !state.showHidden && !state.showSkipped;
  if (listView && state.postedWithinDays !== null) {
    // Counted from the start of this hour, so the query (and its cache entry) stays the same
    // for an hour instead of changing every millisecond.
    const hour = Math.floor(Date.now() / HOUR_MS) * HOUR_MS;
    filter.postedAfter = new Date(hour - state.postedWithinDays * 24 * HOUR_MS).toISOString();
  }

  return {
    page: state.page,
    pageSize: state.pageSize,
    ...(Object.keys(filter).length ? { filter } : {}),
    ...(state.sort ? { sort: state.sort } : {}),
  };
}

export function countActiveFilters(state: JobsTableState): number {
  const listed = Object.values(state.filters).reduce((sum, values) => sum + values.length, 0);
  const others = [
    // The 3-day default is not a filter you set, so it doesn't count (and Clear all keeps it).
    state.postedWithinDays !== DEFAULT_POSTED_DAYS,
    state.minFit !== null,
    state.newOnly,
    state.queueOnly,
  ];
  return listed + others.filter(Boolean).length;
}
