import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { graphqlClient } from './client';
import { sourceStatusOf, useSourceStatus } from './sourceStatus';

describe('sourceStatusOf', () => {
  it('needs no key for the free sources', () => {
    expect(sourceStatusOf('ARBEITSAGENTUR', [], null)).toBe('free');
  });

  it('counts every keyed source as usable while keys load', () => {
    expect(sourceStatusOf('ADZUNA', null, null)).toBe('mine');
  });

  it('uses your own key, then a pool key for JobsPipe, else off', () => {
    expect(sourceStatusOf('JSEARCH', [{ kind: 'JSEARCH' }], null)).toBe('mine');
    expect(sourceStatusOf('JOBHUNTER', [], 'APPROVED')).toBe('shared');
    expect(sourceStatusOf('JSEARCH', [], 'APPROVED')).toBe('off');
    expect(sourceStatusOf('JOBHUNTER', [], 'PENDING')).toBe('off');
  });
});

describe('useSourceStatus', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reads your keys and the pool once both have loaded', async () => {
    vi.spyOn(graphqlClient, 'request').mockImplementation((document: unknown) =>
      Promise.resolve(
        String(document).includes('myPoolKey')
          ? { myPoolKey: { state: 'APPROVED' } }
          : { myApiKeys: [{ kind: 'ADZUNA' }] },
      ),
    );
    const queryClient = new QueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useSourceStatus(), { wrapper });
    await waitFor(() => {
      expect(result.current.ready).toBe(true);
    });
    expect(result.current.status('ADZUNA')).toBe('mine');
    expect(result.current.status('JOBHUNTER')).toBe('shared');
    expect(result.current.status('JSEARCH')).toBe('off');
    expect(result.current.keys).toEqual([{ kind: 'ADZUNA' }]);
  });
});
