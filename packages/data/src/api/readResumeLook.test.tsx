import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { graphqlClient } from './client';
import { useReadResumeLook } from './documents';

describe('useReadResumeLook', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reads the look again, shows the new style and reloads the template list', async () => {
    const style = { resumeTemplate: 'resume', myDesign: { accent: '1F3A68' } };
    const request = vi.spyOn(graphqlClient, 'request').mockResolvedValue({ readResumeLook: style });
    const queryClient = new QueryClient();
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useReadResumeLook(), { wrapper });
    await act(() => result.current.mutateAsync());
    expect(request).toHaveBeenCalledWith(expect.stringContaining('readResumeLook'));
    expect(queryClient.getQueryData(['documentStyle'])).toEqual(style);
    expect(invalidate).toHaveBeenCalledTimes(1);
  });
});
