import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { graphqlClient } from './client';
import { base64Text, EXPORT_JOBS, useExportJobs } from './tableExport';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('table export', () => {
  it('asks the API for the file with the filters and columns', async () => {
    const file = {
      fileName: 'my-jobs-2026-12-16.csv',
      mimeType: 'text/csv',
      base64: 'YQ==',
      rows: 1,
      capped: false,
    };
    const request = vi.spyOn(graphqlClient, 'request').mockResolvedValue({ exportJobs: file });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useExportJobs(), { wrapper });
    const args = {
      filter: { search: 'frontend, react' },
      columns: ['status'],
      format: 'CSV' as const,
      language: 'de',
    };

    let got;
    await act(async () => {
      got = await result.current.mutateAsync(args);
    });

    expect(got).toEqual(file);
    expect(request).toHaveBeenCalledWith(EXPORT_JOBS, args);
  });

  it('reads UTF-8 text out of base64', () => {
    expect(base64Text(btoa(String.fromCharCode(...new TextEncoder().encode('Ölmühle\tA'))))).toBe(
      'Ölmühle\tA',
    );
  });
});
