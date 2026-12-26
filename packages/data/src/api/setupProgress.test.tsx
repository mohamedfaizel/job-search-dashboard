import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { graphqlClient } from './client';
import { autopilotOn, setupProgress, useSaveAchievements, useSetupProgress } from './setupProgress';
import type { ApiKey, Profile, SavedSearch } from './types';

afterEach(() => {
  vi.restoreAllMocks();
});

const empty = {
  resumeFileName: null,
  resumeText: '',
  achievements: '',
  firstName: '',
  lastName: '',
  phone: '',
  address: '',
  workPermit: '',
  languages: [],
} as unknown as Profile;

const full = {
  ...empty,
  resumeFileName: 'cv.pdf',
  achievements: 'a 1\nb 2\nc 3',
  firstName: 'Ada',
  lastName: 'L',
  phone: '1',
  address: 'Berlin',
  workPermit: 'EU',
  languages: ['German A2'],
} as Profile;

const key = (kind: ApiKey['kind']) => ({ kind }) as ApiKey;
const search = (autopilot: boolean) => ({ autopilot }) as SavedSearch;

describe('setupProgress', () => {
  it('is 0% with nothing saved', () => {
    const progress = setupProgress({
      profile: empty,
      keys: undefined,
      poolKey: undefined,
      searches: undefined,
    });
    expect(progress.percent).toBe(0);
    expect(progress.steps.map((step) => step.done)).toEqual(Array(10).fill(false));
    expect(progress.steps.map((step) => step.id)).toEqual([
      'resume',
      'design',
      'personal',
      'ai',
      'sources',
      'achievements',
      'stories',
      'templates',
      'autopilot',
      'google',
    ]);
    expect(progress.steps[5]).toEqual({ id: 'achievements', done: false, count: 0 });
  });

  it('is 100% when every step is done', () => {
    const progress = setupProgress({
      profile: full,
      keys: [key('GEMINI'), key('JOBHUNTER')],
      poolKey: undefined,
      searches: [search(false), search(true)],
      googleAccounts: 1,
      stories: 1,
      templates: 2,
      design: true,
    });
    expect(progress).toMatchObject({ done: 10, total: 10, percent: 100 });
  });

  it('says which personal details are still empty', () => {
    const half = { ...full, phone: ' ', languages: [] } as Profile;
    const step = setupProgress({ profile: half, keys: [], poolKey: undefined, searches: [] })
      .steps[2];
    expect(step).toEqual({
      id: 'personal',
      done: false,
      filled: 4,
      of: 6,
      missing: ['phone', 'languages'],
    });
    const none = setupProgress({ profile: null, keys: [], poolKey: undefined, searches: [] });
    expect(none.steps[2]).toMatchObject({ filled: 0, of: 6 });
  });

  it('adds the People finder step only when People is on, done with a Hunter or Brave key', () => {
    const off = setupProgress({ profile: full, keys: [], poolKey: undefined, searches: [] });
    expect(off.steps.map((step) => step.id)).not.toContain('people');
    const on = setupProgress({
      profile: full,
      keys: [key('BRAVE')],
      poolKey: undefined,
      searches: [],
      people: true,
    });
    expect(on.total).toBe(11);
    expect(on.steps.find((step) => step.id === 'people')?.done).toBe(true);
    const noKey = setupProgress({
      profile: full,
      keys: [key('GEMINI')],
      poolKey: undefined,
      searches: [],
      people: true,
    });
    expect(noKey.steps.find((step) => step.id === 'people')?.done).toBe(false);
  });

  it('counts free sources: any saved search, or a key lent from the pool', () => {
    const viaSearch = setupProgress({
      profile: null,
      keys: [],
      poolKey: undefined,
      searches: [search(false)],
    });
    expect(viaSearch.steps.find((step) => step.id === 'sources')?.done).toBe(true);
    expect(viaSearch.steps.find((step) => step.id === 'autopilot')?.done).toBe(false);
    const viaPool = setupProgress({
      profile: { ...full, resumeFileName: null, resumeText: 'typed' },
      keys: [key('HUNTER')],
      poolKey: { state: 'APPROVED' } as never,
      searches: [],
    });
    // resume, design, personal, ai, sources, achievements, stories, templates, autopilot, google
    expect(viaPool.steps.map((step) => step.done)).toEqual([
      true,
      false,
      true,
      false,
      true,
      true,
      false,
      false,
      false,
      false,
    ]);
    expect(viaPool.percent).toBe(40);
  });

  it('needs every personal detail and a language', () => {
    const progress = setupProgress({
      profile: { ...full, languages: [] },
      keys: [],
      poolKey: undefined,
      searches: [],
    });
    expect(progress.steps.find((step) => step.id === 'personal')?.done).toBe(false);
  });
});

function wrapper() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

describe('useSetupProgress', () => {
  it('reads the profile, keys, pool key, saved searches and Google', async () => {
    vi.spyOn(graphqlClient, 'request').mockImplementation((query: unknown) => {
      const text = String(query);
      if (text.includes('myProfile')) return Promise.resolve({ myProfile: full });
      if (text.includes('myApiKeys')) return Promise.resolve({ myApiKeys: [key('OPENAI')] });
      if (text.includes('myPoolKey')) return Promise.resolve({ myPoolKey: { state: 'NONE' } });
      if (text.includes('documentStyle'))
        return Promise.resolve({ documentStyle: { picked: true } });
      if (text.includes('stories')) return Promise.resolve({ stories: [{ id: 1 }] });
      if (text.includes('messageTemplates')) {
        return Promise.resolve({ messageTemplates: [{ kind: 'connect' }] });
      }
      if (text.includes('gmailStatus')) {
        return Promise.resolve({ gmailStatus: { configured: true, accounts: [{ id: 1 }] } });
      }
      return Promise.resolve({ savedSearches: [search(true)] });
    });
    const { result } = renderHook(() => useSetupProgress(), { wrapper: wrapper() });
    await waitFor(() => {
      expect(result.current.loading).toBe(false);
      expect(result.current.progress.percent).toBe(100);
    });
  });
});

describe('useSaveAchievements', () => {
  it('adds the ticked lines to the bank and keeps the rest of the profile', async () => {
    const request = vi
      .spyOn(graphqlClient, 'request')
      .mockResolvedValue({ updateProfile: { ...full, achievements: 'x\ny' } });
    const { result } = renderHook(() => useSaveAchievements(), { wrapper: wrapper() });
    await act(async () => {
      await result.current.mutateAsync({ profile: { ...full, achievements: 'x' }, lines: ['y'] });
    });
    const variables = (request.mock.calls[0] as unknown[])[1] as { input: Profile };
    expect(variables.input.achievements).toBe('x\ny');
    expect(variables.input.firstName).toBe('Ada');
  });
});

describe('autopilotOn', () => {
  it('keeps the rules and switches Autopilot on', () => {
    const rules = {
      id: 4,
      autopilot: false,
      autoQueueFitMin: 70,
      autoQueueNeedsVisa: true,
      autoHideFitBelow: 30,
      autoQueueMaxPerDay: 5,
      autoKits: true,
      kitScoreTarget: 90,
    };
    expect(autopilotOn({ ...rules, name: 'x' } as unknown as SavedSearch)).toEqual({
      ...rules,
      autopilot: true,
    });
  });
});
