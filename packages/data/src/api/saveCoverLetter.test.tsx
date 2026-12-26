import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { graphqlClient } from './client';
import { chromePrompt, jobInsightsKey, useSaveCoverLetter } from './insights';

describe('useSaveCoverLetter', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('saves the letter and shows the new insights at once', async () => {
    const insights = { jobId: 'a', jobResume: { coverLetter: 'Dear team' } };
    const request = vi
      .spyOn(graphqlClient, 'request')
      .mockResolvedValue({ saveCoverLetter: insights });
    const queryClient = new QueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useSaveCoverLetter(), { wrapper });
    await act(() => result.current.mutateAsync({ jobId: 'a', coverLetter: 'Dear team' }));
    expect(request).toHaveBeenCalledWith(expect.stringContaining('saveCoverLetter'), {
      jobId: 'a',
      coverLetter: 'Dear team',
    });
    expect(queryClient.getQueryData(jobInsightsKey('a'))).toEqual(insights);
  });

  it('writes the Claude in Chrome prompt, with or without the posting link', () => {
    const job = { id: 'a', title: 'Dev', url: 'https://x.test/1', company: { name: 'Acme' } };
    expect(chromePrompt(job as never)).toContain('(https://x.test/1)');
    expect(chromePrompt({ ...job, url: null } as never)).toContain('go to the job posting and');
  });
});
