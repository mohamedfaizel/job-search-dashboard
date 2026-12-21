import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { graphqlClient } from './client';
import {
  adminVideoGuidesKey,
  useAddVideoGuide,
  useAdminVideoGuides,
  useDeleteVideoGuide,
  useOrderVideoGuides,
  useUpdateVideoGuide,
  useVideoGuides,
  videoEmbedUrl,
  videoGuidesKey,
  videoWatchUrl,
} from './videoGuides';

const video = { id: 1, youtubeId: 'AAAAAAAAAAA', title: 'Start', language: 'ALL', visible: true };

function setup() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { queryClient, wrapper };
}

describe('video guide hooks', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('builds the player and YouTube links', () => {
    expect(videoEmbedUrl('AAAAAAAAAAA')).toBe(
      'https://www.youtube-nocookie.com/embed/AAAAAAAAAAA?autoplay=1&rel=0',
    );
    expect(videoWatchUrl('AAAAAAAAAAA')).toBe('https://www.youtube.com/watch?v=AAAAAAAAAAA');
  });

  it('reads the list for a language and the admin list', async () => {
    const request = vi
      .spyOn(graphqlClient, 'request')
      .mockResolvedValue({ videoGuides: [video], adminVideoGuides: [video] });
    const { wrapper } = setup();
    const de = renderHook(() => useVideoGuides('de'), { wrapper });
    const other = renderHook(() => useVideoGuides('fr'), { wrapper });
    const admin = renderHook(() => useAdminVideoGuides(), { wrapper });
    await waitFor(() => {
      expect(de.result.current.data).toEqual([video]);
      expect(other.result.current.data).toEqual([video]);
      expect(admin.result.current.data).toEqual([video]);
    });
    expect(request).toHaveBeenCalledWith(expect.any(String), { locale: 'de' });
    expect(request).toHaveBeenCalledWith(expect.any(String), { locale: 'en' });
  });

  it('adds, changes and deletes, then asks both lists again', async () => {
    const request = vi.spyOn(graphqlClient, 'request').mockResolvedValue({
      addVideoGuide: video,
      updateVideoGuide: { ...video, visible: false },
      deleteVideoGuide: 1,
    });
    const { queryClient, wrapper } = setup();
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    const add = renderHook(() => useAddVideoGuide(), { wrapper });
    const update = renderHook(() => useUpdateVideoGuide(), { wrapper });
    const remove = renderHook(() => useDeleteVideoGuide(), { wrapper });
    await act(async () => {
      await add.result.current.mutateAsync({ url: 'https://youtu.be/x', language: 'ALL' });
      await update.result.current.mutateAsync({ id: 1, visible: false });
      await remove.result.current.mutateAsync(1);
    });
    expect(request).toHaveBeenCalledTimes(3);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: adminVideoGuidesKey });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['videoGuides'] });
  });

  it('puts the new order straight into the admin list', async () => {
    const turned = [{ ...video, id: 2 }, video];
    vi.spyOn(graphqlClient, 'request').mockResolvedValue({ orderVideoGuides: turned });
    const { queryClient, wrapper } = setup();
    queryClient.setQueryData(videoGuidesKey('en'), [video]);
    const order = renderHook(() => useOrderVideoGuides(), { wrapper });
    await act(async () => {
      await order.result.current.mutateAsync([2, 1]);
    });
    expect(queryClient.getQueryData(adminVideoGuidesKey)).toEqual(turned);
    expect(queryClient.getQueryState(videoGuidesKey('en'))?.isInvalidated).toBe(true);
  });
});
