import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { graphqlClient } from './client';
import type { KeyedBoard } from './findJobs';
import {
  findCountries,
  addMore,
  emptyFind,
  FIND_DAYS,
  FIND_FIRST_DAYS,
  findInput,
  findProblem,
  findRows,
  findSavedInput,
  findSources,
  keyedBoards,
  keySkip,
  moreCount,
  moreInput,
  moreSource,
  moreSources,
  noKeySkip,
  savedSearchToFind,
} from './findJobs';
import { apiKeysKey, useSetApiKeyPaused } from './settings';
import type { ApiKey, SavedSearch, SourceCount, SyncJobsResult } from './types';

afterEach(() => {
  vi.restoreAllMocks();
});

const board = (source: KeyedBoard['source'], over: Partial<KeyedBoard> = {}): KeyedBoard => ({
  source,
  status: 'mine',
  paused: false,
  ...over,
});

describe('Find jobs', () => {
  it('starts worldwide, a week back on the first search and 3 days after', () => {
    expect(emptyFind(true)).toMatchObject({ countries: [], maxAgeDays: FIND_FIRST_DAYS });
    expect(emptyFind(false).maxAgeDays).toBe(FIND_DAYS);
    expect(findProblem(emptyFind(false))).toBe('titles');
    expect(findProblem({ ...emptyFind(false), titles: [' ', 'Dev'] })).toBeNull();
  });

  it('knows which keyed boards can run and which you switched off', () => {
    const boards = keyedBoards(
      (source) => (source === 'ADZUNA' ? 'off' : source === 'JOBHUNTER' ? 'shared' : 'mine'),
      [{ kind: 'JSEARCH', paused: true }],
    );
    expect(boards).toEqual([
      { source: 'THEJOBSAPI', status: 'mine', paused: false },
      { source: 'JOBHUNTER', status: 'shared', paused: false },
      { source: 'JSEARCH', status: 'mine', paused: true },
      { source: 'ADZUNA', status: 'off', paused: false },
    ]);
    // Paused and keyless boards stay out; the no-key boards always run.
    expect(findSources(boards)).toEqual(['THEJOBSAPI', 'JOBHUNTER', 'ARBEITSAGENTUR', 'ARBEITNOW']);
  });

  it('puts The Jobs API first, before JobsPipe, and sends it skills and pay', () => {
    const form = {
      ...emptyFind(false),
      titles: ['Dev'],
      skills: ['React'],
      countries: ['US'],
      minSalaryEur: 60000,
    };
    expect(findInput(form, findSources([board('JOBHUNTER'), board('THEJOBSAPI')]))).toMatchObject({
      source: 'THEJOBSAPI',
      extraSources: ['JOBHUNTER', 'ARBEITSAGENTUR', 'ARBEITNOW'],
      skills: ['React'],
      minSalaryEur: 60000,
    });
    expect(findInput(form, ['THEJOBSAPI'])).toMatchObject({
      source: 'THEJOBSAPI',
      skills: ['React'],
    });
  });

  it('sends JobsPipe everything, with up to 100 jobs', () => {
    const form = {
      ...emptyFind(false),
      titles: ['Dev'],
      skills: ['React'],
      countries: ['DE'],
      city: ' Berlin ',
      jobTypes: ['full-time' as const],
      remote: true,
      minSalaryEur: 60000,
      excludeTitles: ['senior', ' '],
    };
    expect(findInput(form, findSources([board('JOBHUNTER')]))).toEqual({
      extraSources: ['ARBEITSAGENTUR', 'ARBEITNOW'],
      titles: ['Dev'],
      skills: ['React'],
      countryCodes: ['DE'],
      locations: ['Berlin'],
      remoteOnly: true,
      excludeTitles: ['senior'],
      employmentTypes: ['full-time'],
      minSalaryEur: 60000,
      maxAgeDays: 3,
      pageSize: 25,
      maxPages: 4,
      onlyNew: true,
    });
  });

  it('keeps pay from the no-key boards, and JSearch and Adzuna to one country', () => {
    const form = {
      ...emptyFind(false),
      titles: ['Dev'],
      skills: ['React'],
      countries: ['AT', 'CH'],
      city: 'Wien',
      minSalaryEur: 60000,
    };
    const input = findInput(form, findSources([board('JSEARCH')]), ['lever:n26']);
    expect(input).toEqual({
      source: 'JSEARCH',
      extraSources: ['ARBEITSAGENTUR', 'COMPANY_BOARDS', 'ARBEITNOW'],
      boards: ['lever:n26'],
      titles: ['Dev'],
      // Skills always go: the no-key boards keep only the jobs that name one. Pay doesn't.
      skills: ['React'],
      // Every country you picked: the API leaves out the boards with no jobs there.
      countryCodes: ['AT', 'CH'],
      maxAgeDays: 3,
      pageSize: 25,
      maxPages: 4,
      onlyNew: true,
    });
    // No country at all: JSearch looks in Germany.
    expect(findInput({ ...form, countries: [] }, ['JSEARCH'])).toMatchObject({
      source: 'JSEARCH',
      countryCodes: ['DE'],
      pageSize: 10,
      maxPages: 1,
    });
    // Nothing picked: the Arbeitsagentur.
    expect(findInput(form, [])).toMatchObject({ source: 'ARBEITSAGENTUR' });
  });

  it('sends the countries you picked to the no-key boards too, so Bahrain skips them', () => {
    const form = { ...emptyFind(false), titles: ['Dev'], countries: ['BH'] };
    expect(findInput(form, findSources([]))).toMatchObject({
      source: 'ARBEITSAGENTUR',
      extraSources: ['ARBEITNOW'],
      countryCodes: ['BH'],
    });
  });

  it('knows which board "More jobs" goes on with, and how many it asks for', () => {
    const count = (source: SourceCount['source'], hasMore: boolean): SourceCount => ({
      source,
      fetched: 100,
      created: 10,
      merged: 0,
      skipped: null,
      hasMore,
    });
    const result = (over: Partial<SyncJobsResult>) =>
      ({ hasMore: false, ...over }) as SyncJobsResult;
    const last = findInput(
      { ...emptyFind(false), titles: ['Dev'] },
      ['JOBHUNTER', 'ARBEITNOW'],
      [],
    );

    // Arbeitnow reads everything in one go; JobsPipe had more.
    expect(
      moreSource(result({ bySource: [count('ARBEITNOW', true), count('JOBHUNTER', true)] }), last),
    ).toBe('JOBHUNTER');
    expect(moreSource(result({ bySource: [count('JOBHUNTER', false)] }), last)).toBeNull();
    // After "More jobs" there is one board and no counts.
    expect(moreSource(result({ hasMore: true }), last)).toBe('JOBHUNTER');
    expect(moreSource(result({ hasMore: true }), { ...last, source: 'ADZUNA' })).toBeNull();
    expect(moreSource(result({ hasMore: true }), { ...last, source: 'THEJOBSAPI' })).toBe(
      'THEJOBSAPI',
    );
    expect(moreSource(result({ hasMore: false }), last)).toBeNull();

    const more = moreInput({ ...last, boards: ['lever:n26'] }, 'JOBHUNTER');
    expect(more).toMatchObject({ source: 'JOBHUNTER', resume: true, titles: ['Dev'] });
    expect(more).not.toHaveProperty('extraSources');
    expect(more).not.toHaveProperty('boards');
    expect(moreCount(last)).toBe(100);
    expect(moreCount({ titles: ['Dev'], pageSize: 10, maxPages: 1 })).toBe(10);
    expect(moreCount({ titles: ['Dev'] })).toBe(100);
  });

  describe('the result alert', () => {
    const count = (
      source: SourceCount['source'],
      over: Partial<SourceCount> = {},
    ): SourceCount => ({
      source,
      fetched: 50,
      created: 5,
      merged: 1,
      skipped: null,
      hasMore: false,
      ...over,
    });
    const result = (over: Partial<SyncJobsResult>) =>
      ({
        fetched: 0,
        created: 0,
        merged: 0,
        hasMore: false,
        warnings: [],
        ...over,
      }) as SyncJobsResult;
    const last = findInput({ ...emptyFind(false), titles: ['Dev'] }, ['JOBHUNTER'], []);

    it('gets more from every board that has more', () => {
      const shown = result({
        bySource: [
          count('JOBHUNTER', { hasMore: true }),
          count('ARBEITNOW', { hasMore: true }),
          count('THEJOBSAPI', { hasMore: true }),
          count('JSEARCH'),
        ],
      });
      expect(moreSources(shown, last)).toEqual(['JOBHUNTER', 'THEJOBSAPI']);
      expect(moreSources(result({ hasMore: true }), last)).toEqual(['JOBHUNTER']);
      expect(moreSources(result({}), last)).toEqual([]);
    });

    it('hides boards with no key, and marks key problems', () => {
      expect(noKeySkip('ADZUNA_KEY_MISSING')).toBe(true);
      expect(noKeySkip('JOBHUNTER_TOKEN_MISSING')).toBe(true);
      expect(noKeySkip('NO_KEY')).toBe(true);
      expect(noKeySkip(null)).toBe(false);
      expect(keySkip('JOBHUNTER_NO_CREDITS')).toBe(true);
      expect(keySkip('THEJOBSAPI_KEY_REJECTED')).toBe(true);
      expect(keySkip('JSEARCH_KEY_MISSING')).toBe(false);
      expect(keySkip('SOURCE_DOWN')).toBe(false);
      expect(keySkip(null)).toBe(false);

      const rows = findRows(
        result({
          bySource: [
            count('JOBHUNTER', { created: 12 }),
            count('ADZUNA', { skipped: 'ADZUNA_KEY_MISSING' }),
            count('JSEARCH', { skipped: 'JSEARCH_LIMIT_REACHED' }),
          ],
        }),
        last,
      );
      expect(rows).toEqual([
        { source: 'JOBHUNTER', created: 12, skipped: null },
        { source: 'JSEARCH', created: 5, skipped: 'JSEARCH_LIMIT_REACHED' },
      ]);
      expect(findRows(result({ created: 3 }), { ...last, source: 'THEJOBSAPI' })).toEqual([
        { source: 'THEJOBSAPI', created: 3, skipped: null },
      ]);
      expect(findRows(result({ created: 3 }), null)[0]?.source).toBe('JOBHUNTER');
    });

    it('adds what "Get more jobs" brought to the board and the total', () => {
      const shown = result({
        fetched: 100,
        created: 10,
        merged: 2,
        hasMore: true,
        warnings: ['a'],
        bySource: [count('JOBHUNTER', { hasMore: true }), count('THEJOBSAPI', { hasMore: true })],
      });
      const after = addMore(
        shown,
        'JOBHUNTER',
        result({ fetched: 40, created: 4, merged: null, hasMore: false, warnings: ['a', 'b'] }),
      );
      expect(after).toMatchObject({ fetched: 140, created: 14, merged: 2, hasMore: true });
      expect(after.warnings).toEqual(['a', 'b']);
      expect(after.bySource?.[0]).toMatchObject({ created: 9, fetched: 90, hasMore: false });
      expect(after.bySource?.[1]).toMatchObject({ created: 5, hasMore: true });

      const one = addMore(
        result({ created: 2, fetched: 5, merged: null, hasMore: true }),
        'JOBHUNTER',
        result({ created: 1, fetched: 5, merged: 1, hasMore: false }),
      );
      expect(one).toMatchObject({ created: 3, fetched: 10, merged: 1, hasMore: false });
    });
  });

  it('sends the languages you picked, and none when you picked any language', () => {
    const form = { ...emptyFind(false), titles: ['Dev'] };
    expect(findInput(form, ['ARBEITNOW'])).not.toHaveProperty('languages');
    expect(findInput({ ...form, languages: ['en', 'de'] }, ['ARBEITNOW'])).toMatchObject({
      languages: ['en', 'de'],
    });
  });

  it('saves a search by name and loads it back', () => {
    const form = { ...emptyFind(false), titles: ['Dev'] };
    expect(findSavedInput(' Mine ', form, ['ARBEITSAGENTUR'])).toMatchObject({
      name: 'Mine',
      source: 'ARBEITSAGENTUR',
    });
    const saved = {
      titles: ['Dev'],
      skills: [],
      countryCodes: ['DE'],
      locations: [],
      employmentTypes: ['part-time'],
      remoteOnly: false,
      minSalaryEur: null,
      maxAgeDays: 7,
      excludeTitles: ['intern'],
      languages: ['en'],
      boards: ['lever:n26'],
    } as unknown as SavedSearch;
    expect(savedSearchToFind(saved)).toEqual({
      form: {
        titles: ['Dev'],
        skills: [],
        countries: ['DE'],
        city: '',
        jobTypes: ['part-time'],
        remote: false,
        minSalaryEur: null,
        maxAgeDays: 7,
        excludeTitles: ['intern'],
        languages: ['en'],
      },
      boards: ['lever:n26'],
    });
    expect(savedSearchToFind({ ...saved, locations: ['Köln'] }).form.city).toBe('Köln');
  });
});

describe('useSetApiKeyPaused', () => {
  function setup(keys: ApiKey[]) {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    queryClient.setQueryData(apiKeysKey, keys);
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    return { queryClient, wrapper };
  }
  const KEY = { kind: 'JSEARCH', last4: 'a1b2', paused: false } as ApiKey;

  it('switches a board off at once, and keeps it off when the API agrees', async () => {
    let answer: (v: unknown) => void = () => undefined;
    vi.spyOn(graphqlClient, 'request').mockImplementation((doc: unknown) =>
      JSON.stringify(doc).includes('setApiKeyPaused')
        ? new Promise((resolve) => {
            answer = resolve;
          })
        : Promise.resolve({ myApiKeys: [{ ...KEY, paused: true }] }),
    );
    const { queryClient, wrapper } = setup([KEY, { ...KEY, kind: 'ADZUNA' }]);
    const { result } = renderHook(() => useSetApiKeyPaused(), { wrapper });
    act(() => {
      result.current.mutate({ kind: 'JSEARCH', paused: true });
    });
    await waitFor(() => {
      expect(queryClient.getQueryData<ApiKey[]>(apiKeysKey)?.[0]?.paused).toBe(true);
    });
    expect(queryClient.getQueryData<ApiKey[]>(apiKeysKey)?.[1]?.paused).toBe(false);
    act(() => {
      answer({ setApiKeyPaused: { kind: 'JSEARCH', paused: true } });
    });
    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
  });

  it('puts the switch back when saving fails', async () => {
    vi.spyOn(graphqlClient, 'request').mockRejectedValue(new Error('offline'));
    const { queryClient, wrapper } = setup([KEY]);
    const { result } = renderHook(() => useSetApiKeyPaused(), { wrapper });
    act(() => {
      result.current.mutate({ kind: 'JSEARCH', paused: true });
    });
    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
    expect(queryClient.getQueryData<ApiKey[]>(apiKeysKey)?.[0]?.paused).toBe(false);
  });
});

describe('findCountries', () => {
  it('lists the common countries first, then every other country A to Z', () => {
    const { top, rest } = findCountries('en', '', []);
    expect(top.map(([code]) => code)).toEqual(['DE', 'AT', 'CH', 'NL', 'GB', 'US']);
    expect(rest.length).toBeGreaterThan(200);
    expect(rest.some(([code]) => code === 'DE')).toBe(false);
    expect(rest).toContainEqual(['BH', 'Bahrain']);
  });

  it('narrows by name or code when you type, and keeps ticked countries', () => {
    const { top, rest } = findCountries('en', ' bah ', ['DE']);
    expect(top).toEqual([['DE', 'Germany']]);
    expect(rest.map(([code]) => code)).toEqual(['BS', 'BH']);
    expect(findCountries('en', 'GB', []).top).toEqual([['GB', 'United Kingdom']]);
    expect(findCountries('de', 'deutsch', []).top).toEqual([['DE', 'Deutschland']]);
  });
});
