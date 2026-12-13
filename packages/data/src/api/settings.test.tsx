import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { meKey } from './auth';
import { graphqlClient } from './client';
import { useSetAiBackup, useSetAiProvider } from './settings';
import type { User } from './types';

const me = { id: 1, aiProvider: 'GEMINI', aiBackup: null } as unknown as User;

function setup() {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  queryClient.setQueryData(meKey, me);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { queryClient, wrapper };
}

describe('AI settings hooks', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('turns the backup AI on and keeps what the API answers', async () => {
    const saved = { ...me, aiBackup: 'NOVA' };
    const request = vi.spyOn(graphqlClient, 'request').mockResolvedValue({ setAiBackup: saved });
    const { queryClient, wrapper } = setup();
    const { result } = renderHook(() => useSetAiBackup(), { wrapper });

    await act(() => result.current.mutateAsync('NOVA'));

    expect(request).toHaveBeenCalledWith(expect.stringContaining('setAiBackup'), {
      provider: 'NOVA',
    });
    expect(queryClient.getQueryData(meKey)).toEqual(saved);
  });

  it('shows the new main AI at once and goes back when saving fails', async () => {
    let fail: (error: Error) => void = () => undefined;
    vi.spyOn(graphqlClient, 'request').mockReturnValue(
      new Promise((_resolve, reject) => {
        fail = reject;
      }),
    );
    const { queryClient, wrapper } = setup();
    const { result } = renderHook(() => useSetAiProvider(), { wrapper });

    act(() => {
      result.current.mutate('NOVA');
    });
    await waitFor(() => {
      expect(queryClient.getQueryData<User>(meKey)?.aiProvider).toBe('NOVA');
    });

    act(() => {
      fail(new Error('offline'));
    });
    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
    expect(queryClient.getQueryData<User>(meKey)?.aiProvider).toBe('GEMINI');
  });
});
