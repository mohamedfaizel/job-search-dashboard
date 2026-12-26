import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { graphqlClient } from './client';
import type { Rewrite } from './rewrite';
import {
  jobRewriteKey,
  useAnswerFormQuestion,
  useChooseRewrite,
  useEditRewriteLine,
  useJobRewrite,
  useRewritePrompt,
  useRewriteResume,
  useSaveRewriteReply,
} from './rewrite';

const REWRITE: Rewrite = {
  changes: [],
  scoreBefore: 71,
  scoreAfter: 89,
  unchanged: 12,
  text: 'Jane',
  preview: [{ line: 1, text: 'Jane', changed: false, mine: false }],
};

function setup() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { queryClient, invalidate, wrapper };
}

describe('rewrite hooks', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reads the rewrite and the chat prompt', async () => {
    vi.spyOn(graphqlClient, 'request').mockImplementation((doc: unknown) =>
      Promise.resolve(
        String(doc).includes('rewritePrompt') ? { rewritePrompt: 'P' } : { jobRewrite: REWRITE },
      ),
    );
    const { wrapper } = setup();
    const rewrite = renderHook(() => useJobRewrite('a'), { wrapper });
    const prompt = renderHook(() => useRewritePrompt('a', true), { wrapper });
    await waitFor(() => {
      expect(rewrite.result.current.data).toEqual(REWRITE);
      expect(prompt.result.current.data).toBe('P');
    });
  });

  it('shows each change at once and reloads the job insights', async () => {
    const request = vi.spyOn(graphqlClient, 'request').mockImplementation((doc: unknown) => {
      const name = /mutation (\w+)/.exec(String(doc))?.[1] ?? '';
      const field = name.charAt(0).toLowerCase() + name.slice(1);
      return Promise.resolve({ [field]: REWRITE });
    });
    const { queryClient, invalidate, wrapper } = setup();
    const write = renderHook(() => useRewriteResume('a'), { wrapper });
    await act(() => write.result.current.mutateAsync());
    const paste = renderHook(() => useSaveRewriteReply('a'), { wrapper });
    await act(() => paste.result.current.mutateAsync('{"changes":[]}'));
    const choose = renderHook(() => useChooseRewrite('a'), { wrapper });
    await act(() => choose.result.current.mutateAsync({ line: 4, keep: false }));
    expect(request).toHaveBeenCalledWith(expect.stringContaining('chooseRewrite'), {
      jobId: 'a',
      keep: false,
      line: 4,
    });
    const edit = renderHook(() => useEditRewriteLine('a'), { wrapper });
    await act(() => edit.result.current.mutateAsync({ line: 2, text: 'Mine' }));
    expect(request).toHaveBeenCalledWith(expect.stringContaining('editRewriteLine'), {
      jobId: 'a',
      line: 2,
      text: 'Mine',
    });
    expect(queryClient.getQueryData(jobRewriteKey('a'))).toEqual(REWRITE);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['insights', 'a'] });
  });

  it('answers a form question and reloads saved answers after an AI answer', async () => {
    vi.spyOn(graphqlClient, 'request')
      .mockResolvedValueOnce({ answerFormQuestion: { question: 'Q', answer: 'A', source: 'AI' } })
      .mockResolvedValueOnce({
        answerFormQuestion: { question: 'N', answer: '1 month', source: 'PROFILE' },
      });
    const { invalidate, wrapper } = setup();
    const { result } = renderHook(() => useAnswerFormQuestion('a'), { wrapper });
    await act(() => result.current.mutateAsync('Q'));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['savedAnswers'] });
    invalidate.mockClear();
    await act(() => result.current.mutateAsync('N'));
    expect(invalidate).not.toHaveBeenCalled();
  });
});
