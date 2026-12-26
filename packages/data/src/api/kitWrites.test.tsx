import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { graphqlClient } from './client';
import { kitWritesOf, queryKeys, useSetKitWrites } from './hooks';
import type { SavedSearch } from './types';

afterEach(() => {
  vi.restoreAllMocks();
});

const search = (kitWriteCover: boolean, kitWriteAnswers: boolean) =>
  ({ id: 1, kitWriteCover, kitWriteAnswers }) as SavedSearch;

describe('Settings › Apply kits', () => {
  it('shows a switch on only when every saved search has it on', () => {
    expect(kitWritesOf(undefined)).toEqual({ cover: null, answers: null });
    expect(kitWritesOf([search(false, true), search(false, true)])).toEqual({
      cover: false,
      answers: true,
    });
    expect(kitWritesOf([search(true, true), search(false, false)])).toEqual({
      cover: null,
      answers: null,
    });
  });

  it('switches all saved searches and keeps the new list', async () => {
    const after = [search(true, true)];
    const request = vi.spyOn(graphqlClient, 'request').mockResolvedValue({ setKitWrites: after });
    const client = new QueryClient();
    const { result } = renderHook(() => useSetKitWrites(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    });
    await act(async () => {
      await result.current.mutateAsync({ cover: true });
    });
    expect((request.mock.calls[0] as unknown[])[1]).toEqual({ cover: true });
    expect(client.getQueryData(queryKeys.savedSearches)).toEqual(after);
  });
});
