import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { graphqlClient } from './client';
import type { JobPeople } from './people';
import {
  BLOCK_CONTACT,
  DELETE_CONTACT,
  PEOPLE_POLL_LIMIT_MS,
  peopleKeys,
  LINKEDIN_ROLES,
  peopleSearchLinks,
  useAddContact,
  useContactDetail,
  useDeleteAllContacts,
  useFindPeople,
  useImproveOutreachDraft,
  useJobPeople,
  useFindWithHunter,
  useHunterSearchUsage,
  useJobPeopleCounts,
  useMarkOutreachSent,
  useMergeContacts,
  useOutreachDraft,
  usePeopleEnabled,
  usePeopleSummary,
  useRemoveContact,
  useSetCompanyWebsite,
  useSetContactState,
} from './people';

const tab: JobPeople = {
  jobId: 'job-1',
  website: 'https://acme.example',
  websiteIsYours: false,
  companyName: 'Acme GmbH',
  websiteFound: false,
  search: { status: 'DONE', error: null, finishedAt: null, pages: [] },
  contacts: [],
};

function setup() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { queryClient, wrapper };
}

/** Puts a query in the cache for each People key, so we can see which ones a change marks old. */
function seed(queryClient: QueryClient) {
  queryClient.setQueryData(peopleKeys.enabled, true);
  queryClient.setQueryData(peopleKeys.job('job-1'), tab);
  queryClient.setQueryData(peopleKeys.counts, new Map());
  queryClient.setQueryData(peopleKeys.summary, {
    contacts: 0,
    jobs: 0,
    blocked: 0,
    hasData: false,
  });
}

const stale = (queryClient: QueryClient, key: readonly unknown[]) =>
  queryClient.getQueryState(key)?.isInvalidated;

describe('People hooks', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reads the switch, the tab, the counts and the summary', async () => {
    vi.spyOn(graphqlClient, 'request').mockResolvedValue({
      peopleEnabled: true,
      jobPeople: tab,
      jobPeopleCounts: [{ jobId: 'job-1', count: 3 }],
      peopleSummary: { contacts: 3, jobs: 1, blocked: 0, hasData: true },
    });
    const { wrapper } = setup();
    const enabled = renderHook(() => usePeopleEnabled(), { wrapper });
    const people = renderHook(() => useJobPeople('job-1'), { wrapper });
    const counts = renderHook(() => useJobPeopleCounts(), { wrapper });
    const summary = renderHook(() => usePeopleSummary(), { wrapper });

    await waitFor(() => {
      expect(enabled.result.current.data).toBe(true);
    });
    await waitFor(() => {
      expect(people.result.current.data).toEqual(tab);
    });
    await waitFor(() => {
      expect(counts.result.current.data?.get('job-1')).toBe(3);
    });
    await waitFor(() => {
      expect(summary.result.current.data).toEqual({
        contacts: 3,
        jobs: 1,
        blocked: 0,
        hasData: true,
      });
    });
  });

  it('asks again while a search runs, and stops when it is done', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const running = { ...tab, search: { ...tab.search, status: 'RUNNING' } } as JobPeople;
    const request = vi
      .spyOn(graphqlClient, 'request')
      .mockResolvedValueOnce({ jobPeople: running })
      .mockResolvedValue({ jobPeople: tab });
    const { wrapper } = setup();
    const { result } = renderHook(() => useJobPeople('job-1'), { wrapper });

    await waitFor(() => {
      expect(result.current.data?.search?.status).toBe('RUNNING');
    });
    await act(() => vi.advanceTimersByTimeAsync(2100));
    await waitFor(() => {
      expect(result.current.data?.search?.status).toBe('DONE');
    });
    const calls = request.mock.calls.length;
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(request.mock.calls.length).toBe(calls);
    vi.useRealTimers();
  });

  it('stops asking after 3 minutes of one search, and asks again on "check again" (L10)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const running = { ...tab, search: { ...tab.search, status: 'RUNNING' } } as JobPeople;
    const request = vi.spyOn(graphqlClient, 'request').mockResolvedValue({ jobPeople: running });
    const { wrapper } = setup();
    const { result } = renderHook(() => useJobPeople('job-1'), { wrapper });

    await waitFor(() => {
      expect(result.current.data?.search?.status).toBe('RUNNING');
    });
    expect(result.current.waitedTooLong).toBe(false);
    await act(() => vi.advanceTimersByTimeAsync(PEOPLE_POLL_LIMIT_MS + 100));
    await waitFor(() => {
      expect(result.current.waitedTooLong).toBe(true);
    });
    const calls = request.mock.calls.length;
    // About 90 polls in 3 minutes, then none.
    expect(calls).toBeGreaterThan(80);
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(request.mock.calls.length).toBe(calls);

    request.mockResolvedValue({ jobPeople: tab });
    act(() => {
      result.current.checkAgain();
    });
    await waitFor(() => {
      expect(result.current.data?.search?.status).toBe('DONE');
    });
    expect(result.current.waitedTooLong).toBe(false);
    vi.useRealTimers();
  });

  it('does not load the tab until it is opened', () => {
    const request = vi.spyOn(graphqlClient, 'request');
    const { wrapper } = setup();
    renderHook(() => useJobPeople('job-1', false), { wrapper });
    expect(request).not.toHaveBeenCalled();
  });

  it('stores the tab that "Find people" and the website answer', async () => {
    const found = { ...tab, website: 'https://found.example' };
    const typed = { ...tab, website: 'https://mine.example', websiteIsYours: true };
    const request = vi
      .spyOn(graphqlClient, 'request')
      .mockResolvedValueOnce({ findPeople: found })
      .mockResolvedValueOnce({ setCompanyWebsite: typed });
    const { queryClient, wrapper } = setup();

    const find = renderHook(() => useFindPeople('job-1'), { wrapper });
    await act(() => find.result.current.mutateAsync());
    expect(queryClient.getQueryData(peopleKeys.job('job-1'))).toEqual(found);

    const site = renderHook(() => useSetCompanyWebsite('job-1'), { wrapper });
    await act(() => site.result.current.mutateAsync('mine.example'));
    expect(queryClient.getQueryData(peopleKeys.job('job-1'))).toEqual(typed);
    expect(request).toHaveBeenLastCalledWith(expect.any(String), {
      jobId: 'job-1',
      website: 'mine.example',
    });
  });

  it('marks people data old after each change, but not the on/off switch', async () => {
    const request = vi.spyOn(graphqlClient, 'request').mockResolvedValue({
      setContactState: true,
      addContact: { id: 9 },
      mergeContacts: true,
      deleteAllContacts: 2,
    });
    const { queryClient, wrapper } = setup();

    const state = renderHook(() => useSetContactState('job-1'), { wrapper }).result;
    const add = renderHook(() => useAddContact(), { wrapper }).result;
    const merge = renderHook(() => useMergeContacts(), { wrapper }).result;
    const clear = renderHook(() => useDeleteAllContacts(), { wrapper }).result;
    const changes: (() => Promise<unknown>)[] = [
      () => state.current.mutateAsync({ contactId: 1, state: 'KEPT' }),
      () => add.current.mutateAsync({ jobId: 'job-1', name: 'Clara', url: 'https://x' }),
      () => merge.current.mutateAsync({ keepId: 1, mergeId: 2 }),
      () => clear.current.mutateAsync(),
    ];

    for (const run of changes) {
      seed(queryClient);
      await act(run);
      expect(stale(queryClient, peopleKeys.job('job-1'))).toBe(true);
      expect(stale(queryClient, peopleKeys.counts)).toBe(true);
      expect(stale(queryClient, peopleKeys.summary)).toBe(true);
      expect(stale(queryClient, peopleKeys.enabled)).toBe(false);
    }
    expect(request).toHaveBeenCalledWith(expect.any(String), {
      input: { contactId: 1, state: 'KEPT', jobId: 'job-1' },
    });
  });

  it('deletes, or blocks so the person is never shown again', async () => {
    const request = vi.spyOn(graphqlClient, 'request').mockResolvedValue({});
    const { wrapper } = setup();
    const { result } = renderHook(() => useRemoveContact(), { wrapper });

    await act(() => result.current.mutateAsync({ contactId: 4, block: false }));
    expect(request).toHaveBeenLastCalledWith(DELETE_CONTACT, { contactId: 4 });
    await act(() => result.current.mutateAsync({ contactId: 5, block: true }));
    expect(request).toHaveBeenLastCalledWith(BLOCK_CONTACT, { contactId: 5 });
  });

  it('reads a draft, improves it, and notes "I sent it"', async () => {
    const input = { jobId: 'job-1', contactId: 1 };
    const draft = { subject: 'Hello', body: 'Hi', sourceLine: 'Found on', removed: [] };
    const request = vi.spyOn(graphqlClient, 'request').mockResolvedValue({
      outreachDraft: { ...draft, to: null, language: 'en', facts: [], sentAt: null },
      improveOutreachDraft: draft,
      markOutreachSent: '2026-12-02T10:00:00.000Z',
    });
    const { queryClient, wrapper } = setup();
    const read = renderHook(() => useOutreachDraft(input), { wrapper });
    await waitFor(() => {
      expect(read.result.current.data?.subject).toBe('Hello');
    });

    const improve = renderHook(() => useImproveOutreachDraft(), { wrapper }).result;
    await expect(act(() => improve.current.mutateAsync(input))).resolves.toEqual(draft);

    const sent = renderHook(() => useMarkOutreachSent(), { wrapper }).result;
    seed(queryClient);
    await act(() => sent.current.mutateAsync({ input, sent: true }));
    expect(request).toHaveBeenCalledWith(expect.any(String), { input, sent: true });
    expect(stale(queryClient, peopleKeys.job('job-1'))).toBe(true);
  });

  it('reads one person across all jobs, only when asked for one', async () => {
    const detail = { id: 3, name: 'Anna', jobs: [] };
    const request = vi.spyOn(graphqlClient, 'request').mockResolvedValue({ contactDetail: detail });
    const { wrapper } = setup();
    const none = renderHook(() => useContactDetail(null), { wrapper });
    const one = renderHook(() => useContactDetail(3), { wrapper });
    await waitFor(() => {
      expect(one.result.current.data).toEqual(detail);
    });
    expect(none.result.current.fetchStatus).toBe('idle');
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith(expect.stringContaining('ContactDetail'), { id: 3 });
  });
});

describe('Find with Hunter', () => {
  it('asks Hunter now, puts the answer on the People tab and reloads the day count', async () => {
    const withHunter = { ...tab, contacts: [] };
    const request = vi
      .spyOn(graphqlClient, 'request')
      .mockImplementation((query: unknown) =>
        Promise.resolve(
          String(query).includes('hunterSearchUsage')
            ? { hunterSearchUsage: { left: 19, limit: 20 } }
            : { findPeopleWithHunter: withHunter },
        ),
      );
    const { queryClient, wrapper } = setup();
    const usage = renderHook(() => useHunterSearchUsage(), { wrapper });
    await waitFor(() => {
      expect(usage.result.current.data).toEqual({ left: 19, limit: 20 });
    });
    const find = renderHook(() => useFindWithHunter('job-1'), { wrapper });
    await act(() => find.result.current.mutateAsync());
    expect(queryClient.getQueryData(peopleKeys.job('job-1'))).toBe(withHunter);
    expect(request).toHaveBeenCalledWith(expect.stringContaining('findPeopleWithHunter'), {
      jobId: 'job-1',
    });
    // The day count is asked again after the search.
    await waitFor(() => {
      expect(
        request.mock.calls.filter(([q]) => JSON.stringify(q).includes('hunterSearchUsage')),
      ).toHaveLength(2);
    });
  });
});

describe('peopleSearchLinks', () => {
  it('searches Google for the company without its legal ending and the roles that hire', () => {
    const links = peopleSearchLinks('Müller Logistik GmbH & Co. KG');
    const q = new URL(links.google).searchParams.get('q');
    expect(q).toMatch(/^site:linkedin\.com\/in "Müller Logistik" \(recruiter OR /);
    expect(q).toContain('teamleiter');
  });

  it('gives LinkedIn one short search per role, which its search box can answer', () => {
    const links = peopleSearchLinks('Müller Logistik GmbH & Co. KG');
    const keywords = (url: string) => new URL(url).searchParams.get('keywords');
    expect(links.linkedin.startsWith('https://www.linkedin.com/search/results/people/')).toBe(true);
    expect(keywords(links.linkedin)).toBe('Müller Logistik recruiter');
    expect(keywords(links.linkedinByRole.hr)).toBe('Müller Logistik HR');
    expect(keywords(links.linkedinByRole.teamLead)).toBe('Müller Logistik team lead');
    expect(keywords(links.linkedinByRole.hiringManager)).toBe('Müller Logistik hiring manager');
    expect(Object.keys(links.linkedinByRole)).toEqual([...LINKEDIN_ROLES]);
  });

  it('keeps a name that is only a legal word, and drops quotes', () => {
    expect(new URL(peopleSearchLinks('AG').linkedin).searchParams.get('keywords')).toBe(
      'AG recruiter',
    );
    expect(new URL(peopleSearchLinks('Say "Hi" AG').google).searchParams.get('q')).toContain(
      '"Say Hi" ',
    );
  });
});
