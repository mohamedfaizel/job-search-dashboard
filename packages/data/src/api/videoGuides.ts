import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { graphqlClient } from './client';
import {
  ADD_VIDEO_GUIDE,
  ADMIN_VIDEO_GUIDES,
  DELETE_VIDEO_GUIDE,
  ORDER_VIDEO_GUIDES,
  UPDATE_VIDEO_GUIDE,
  VIDEO_GUIDES,
} from './operations';
import type { VideoGuide, VideoLanguage } from './types';

export const videoGuidesKey = (locale: string) => ['videoGuides', locale] as const;
export const adminVideoGuidesKey = ['admin', 'videoGuides'] as const;

/** The player link for a video. youtube-nocookie keeps YouTube's cookies away until it plays. */
export function videoEmbedUrl(youtubeId: string): string {
  return `https://www.youtube-nocookie.com/embed/${youtubeId}?autoplay=1&rel=0`;
}

/** The YouTube page for a video (the phone app opens it there). */
export function videoWatchUrl(youtubeId: string): string {
  return `https://www.youtube.com/watch?v=${youtubeId}`;
}

/** Shown video guides for a page language ('en' or 'de'). Visitors can read them too. */
export function useVideoGuides(locale: string) {
  const lang = locale === 'de' ? 'de' : 'en';
  return useQuery({
    queryKey: videoGuidesKey(lang),
    queryFn: async () =>
      (await graphqlClient.request<{ videoGuides: VideoGuide[] }>(VIDEO_GUIDES, { locale: lang }))
        .videoGuides,
    staleTime: 5 * 60_000,
  });
}

/** Every video guide, hidden ones too. Admins only. */
export function useAdminVideoGuides(enabled = true) {
  return useQuery({
    queryKey: adminVideoGuidesKey,
    queryFn: async () =>
      (await graphqlClient.request<{ adminVideoGuides: VideoGuide[] }>(ADMIN_VIDEO_GUIDES))
        .adminVideoGuides,
    enabled,
  });
}

/** After a change, the admin list takes the new rows and About us asks again. */
function useSaved() {
  const queryClient = useQueryClient();
  return async (list?: VideoGuide[]) => {
    if (list) queryClient.setQueryData(adminVideoGuidesKey, list);
    else await queryClient.invalidateQueries({ queryKey: adminVideoGuidesKey });
    await queryClient.invalidateQueries({ queryKey: ['videoGuides'] });
  };
}

/** Adds a YouTube link. An empty title is read from YouTube. */
export function useAddVideoGuide() {
  const saved = useSaved();
  return useMutation({
    mutationFn: async (input: { url: string; title?: string; language: VideoLanguage }) =>
      (await graphqlClient.request<{ addVideoGuide: VideoGuide }>(ADD_VIDEO_GUIDE, { input }))
        .addVideoGuide,
    onSuccess: () => saved(),
  });
}

/** Changes a video's title, language or whether it shows. */
export function useUpdateVideoGuide() {
  const saved = useSaved();
  return useMutation({
    mutationFn: async (input: {
      id: number;
      title?: string;
      language?: VideoLanguage;
      visible?: boolean;
    }) =>
      (
        await graphqlClient.request<{ updateVideoGuide: VideoGuide }>(UPDATE_VIDEO_GUIDE, {
          input,
        })
      ).updateVideoGuide,
    onSuccess: () => saved(),
  });
}

/** Deletes one video guide. */
export function useDeleteVideoGuide() {
  const saved = useSaved();
  return useMutation({
    mutationFn: async (id: number) =>
      (await graphqlClient.request<{ deleteVideoGuide: number }>(DELETE_VIDEO_GUIDE, { id }))
        .deleteVideoGuide,
    onSuccess: () => saved(),
  });
}

/** Saves a new order (every id, each once). */
export function useOrderVideoGuides() {
  const saved = useSaved();
  return useMutation({
    mutationFn: async (ids: number[]) =>
      (await graphqlClient.request<{ orderVideoGuides: VideoGuide[] }>(ORDER_VIDEO_GUIDES, { ids }))
        .orderVideoGuides,
    onSuccess: (list) => saved(list),
  });
}
