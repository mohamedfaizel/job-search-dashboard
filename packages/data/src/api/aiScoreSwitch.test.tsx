import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useUpdateAppSettings } from './admin';
import { graphqlClient } from './client';
import { usePhoneApp } from './phoneApp';
import { aiScoreEnabledKey, useAiScoreEnabled } from './resumeMatcher';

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

describe('AI score switch', () => {
  it('reads whether the AI score is on, and asks again after an admin changes it', async () => {
    const answers = [false, true];
    const request = vi.spyOn(graphqlClient, 'request').mockImplementation((doc: unknown) => {
      const text = JSON.stringify(doc);
      if (text.includes('aiScoreEnabled')) {
        return Promise.resolve({ aiScoreEnabled: answers.shift() });
      }
      return Promise.resolve({ updateAppSettings: { aiScoreOn: true } });
    });
    const { queryClient, wrapper } = setup();
    const { result } = renderHook(
      () => ({ enabled: useAiScoreEnabled(), update: useUpdateAppSettings() }),
      { wrapper },
    );

    await waitFor(() => {
      expect(result.current.enabled.data).toBe(false);
    });
    await act(() => result.current.update.mutateAsync({ aiScoreOn: true }));
    await waitFor(() => {
      expect(queryClient.getQueryData(aiScoreEnabledKey)).toBe(true);
    });
    expect(request).toHaveBeenCalledTimes(3);
  });

  it('reads the newest phone app', async () => {
    vi.spyOn(graphqlClient, 'request').mockResolvedValue({
      phoneApp: { latestVersion: '0.3.0', downloadUrl: 'https://x.test/a.apk' },
    });
    const { wrapper } = setup();
    const { result } = renderHook(() => usePhoneApp(), { wrapper });
    await waitFor(() => {
      expect(result.current.data?.latestVersion).toBe('0.3.0');
    });
  });
});
