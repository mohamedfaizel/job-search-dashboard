import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { graphqlClient } from './client';
import {
  isNewerVersion,
  phoneAppLinksKey,
  useClearPhoneAppLink,
  usePhoneApp,
  usePhoneAppLinks,
  useSetPhoneAppLink,
} from './phoneApp';

describe('isNewerVersion', () => {
  it('compares each number, not the text', () => {
    expect(isNewerVersion('0.10.0', '0.9.2')).toBe(true);
    expect(isNewerVersion('0.3', '0.3.0')).toBe(false);
    expect(isNewerVersion('0.3.1', '0.3')).toBe(true);
    expect(isNewerVersion('0.2.0', '0.3.0')).toBe(false);
  });

  it('is never newer when a version is missing or not numbers', () => {
    expect(isNewerVersion(null, '0.1.0')).toBe(false);
    expect(isNewerVersion('0.3.0', null)).toBe(false);
    expect(isNewerVersion('beta', '0.1.0')).toBe(false);
  });
});

function setup() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { queryClient, wrapper };
}

const links = {
  android: { version: '0.3.0', url: 'https://x.test/a.apk', qrSvg: '<svg/>', savedAt: null },
  ios: null,
};

describe('phone app link hooks', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reads the banner info and the links', async () => {
    vi.spyOn(graphqlClient, 'request').mockResolvedValue({
      phoneApp: { latestVersion: '0.3.0', downloadUrl: 'https://x.test/a.apk', ...links },
    });
    const { wrapper } = setup();
    const banner = renderHook(() => usePhoneApp(), { wrapper });
    const page = renderHook(() => usePhoneAppLinks(), { wrapper });
    await waitFor(() => {
      expect(banner.result.current.data?.latestVersion).toBe('0.3.0');
      expect(page.result.current.data?.android?.version).toBe('0.3.0');
    });
  });

  it('saves and clears, then keeps the new links and asks the banner again', async () => {
    const request = vi.spyOn(graphqlClient, 'request').mockResolvedValue({
      setPhoneAppLink: links,
      clearPhoneAppLink: { android: null, ios: null },
    });
    const { queryClient, wrapper } = setup();
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    const set = renderHook(() => useSetPhoneAppLink(), { wrapper });
    const clear = renderHook(() => useClearPhoneAppLink(), { wrapper });
    await act(async () => {
      await set.result.current.mutateAsync({
        platform: 'ANDROID',
        version: '0.3.0',
        url: 'https://x.test/a.apk',
      });
    });
    expect(queryClient.getQueryData(phoneAppLinksKey)).toEqual(links);
    expect(request).toHaveBeenCalledWith(expect.any(String), {
      input: { platform: 'ANDROID', version: '0.3.0', url: 'https://x.test/a.apk' },
    });
    await act(async () => {
      await clear.result.current.mutateAsync('IOS');
    });
    expect(request).toHaveBeenCalledWith(expect.any(String), { platform: 'IOS' });
    expect(queryClient.getQueryData(phoneAppLinksKey)).toEqual({ android: null, ios: null });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['phoneApp'] });
  });
});
