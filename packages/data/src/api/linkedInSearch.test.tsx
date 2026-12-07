import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { graphqlClient } from './client';
import type { LinkedInPerson } from './linkedInSearch';
import {
  contactFromSearch,
  FIND_PEOPLE_ON_LINKEDIN,
  LINKEDIN_SEARCH_USAGE,
  linkedInUsageKey,
  useAddFromSearch,
  useFindPeopleOnLinkedIn,
  useLinkedInSearchUsage,
} from './linkedInSearch';
import { ADD_CONTACT } from './people';

const lea: LinkedInPerson = {
  name: 'Lea Probe',
  title: null,
  url: 'https://www.linkedin.com/in/lea',
  roleKind: 'RECRUITER',
};

function setup() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { queryClient, wrapper };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Find automatically (Brave)', () => {
  it('reads how many searches are left today', async () => {
    const request = vi
      .spyOn(graphqlClient, 'request')
      .mockResolvedValue({ linkedInSearchUsage: { left: 7, limit: 10 } });
    const { wrapper } = setup();
    const { result } = renderHook(() => useLinkedInSearchUsage(), { wrapper });
    await waitFor(() => {
      expect(result.current.data).toEqual({ left: 7, limit: 10 });
    });
    expect(request).toHaveBeenCalledWith(LINKEDIN_SEARCH_USAGE);
  });

  it('searches once and keeps the new count; an error asks for the count again', async () => {
    const request = vi.spyOn(graphqlClient, 'request').mockResolvedValue({
      findPeopleOnLinkedIn: { people: [lea], left: 5, limit: 10 },
    });
    const { queryClient, wrapper } = setup();
    const { result } = renderHook(() => useFindPeopleOnLinkedIn('job-1'), { wrapper });
    await act(() => result.current.mutateAsync());
    expect(request).toHaveBeenCalledWith(FIND_PEOPLE_ON_LINKEDIN, { jobId: 'job-1' });
    await waitFor(() => {
      expect(result.current.data?.people).toEqual([lea]);
    });
    expect(queryClient.getQueryData(linkedInUsageKey)).toEqual({ left: 5, limit: 10 });

    request.mockRejectedValueOnce(new Error('limit'));
    await act(() => result.current.mutateAsync().catch(() => undefined));
    expect(queryClient.getQueryState(linkedInUsageKey)?.isInvalidated).toBe(true);
  });

  it('✓ saves the person as added by you, with the link and a note', async () => {
    expect(
      contactFromSearch('job-1', { ...lea, title: 'Recruiter' }, 'From a search result'),
    ).toEqual({
      jobId: 'job-1',
      name: 'Lea Probe',
      title: 'Recruiter',
      url: 'https://www.linkedin.com/in/lea',
      note: 'From a search result',
    });
    const request = vi.spyOn(graphqlClient, 'request').mockResolvedValue({ addContact: { id: 9 } });
    const { wrapper } = setup();
    const { result } = renderHook(() => useAddFromSearch('job-1'), { wrapper });
    await act(() => result.current.add(lea, 'note'));
    expect(request).toHaveBeenCalledWith(ADD_CONTACT, {
      input: { jobId: 'job-1', name: 'Lea Probe', title: undefined, url: lea.url, note: 'note' },
    });
  });
});
