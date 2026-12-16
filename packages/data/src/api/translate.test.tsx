import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { graphqlClient } from './client';
import {
  googleTranslateUrl,
  JOB_TRANSLATION,
  jobTranslationKey,
  sameLanguage,
  TRANSLATE_JOB,
  TRANSLATE_LINK_CHARS,
  useJobTranslation,
  useTranslateJob,
} from './translate';

afterEach(() => {
  vi.restoreAllMocks();
});

function wrap(client = new QueryClient()) {
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
}

describe('job ad translation', () => {
  it('reads the saved translation only when asked', async () => {
    const saved = { jobId: 'j', language: 'en', text: 'Hi' };
    const request = vi.spyOn(graphqlClient, 'request').mockResolvedValue({ jobTranslation: saved });
    const { result, rerender } = renderHook(
      ({ on }: { on: boolean }) => useJobTranslation('j', 'en', on),
      { wrapper: wrap(), initialProps: { on: false } },
    );
    expect(request).not.toHaveBeenCalled();
    rerender({ on: true });
    await waitFor(() => {
      expect(result.current.data).toEqual(saved);
    });
    expect(request).toHaveBeenCalledWith(JOB_TRANSLATION, { jobId: 'j', language: 'en' });
  });

  it('translates and keeps the answer for the next look', async () => {
    const saved = { jobId: 'j', language: 'de', text: 'Hallo' };
    const request = vi.spyOn(graphqlClient, 'request').mockResolvedValue({ translateJob: saved });
    const client = new QueryClient();
    const { result } = renderHook(() => useTranslateJob('j', 'de'), { wrapper: wrap(client) });
    await act(async () => {
      await result.current.mutateAsync();
    });
    expect(request).toHaveBeenCalledWith(TRANSLATE_JOB, { jobId: 'j', language: 'de' });
    expect(client.getQueryData(jobTranslationKey('j', 'de'))).toEqual(saved);
  });

  it('builds a Google Translate link with the start of the ad', () => {
    const url = new URL(googleTranslateUrl('x'.repeat(TRANSLATE_LINK_CHARS + 50), 'de'));
    expect(url.host).toBe('translate.google.com');
    expect(url.searchParams.get('tl')).toBe('de');
    expect(url.searchParams.get('text')).toHaveLength(TRANSLATE_LINK_CHARS);
  });

  it('knows when the ad is already in the app language', () => {
    expect(sameLanguage('de', 'de')).toBe(true);
    expect(sameLanguage('EN-us', 'en')).toBe(true);
    expect(sameLanguage(null, 'en')).toBe(false);
    expect(sameLanguage('de', 'en')).toBe(false);
  });
});
