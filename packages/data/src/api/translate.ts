import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { graphqlClient } from './client';

/** A job ad your AI translated into one app language, saved so it is translated only once. */
export interface JobTranslation {
  jobId: string;
  language: string;
  text: string;
}

export const JOB_TRANSLATION = /* GraphQL */ `
  query JobTranslation($jobId: ID!, $language: String!) {
    jobTranslation(jobId: $jobId, language: $language) {
      jobId
      language
      text
    }
  }
`;

export const TRANSLATE_JOB = /* GraphQL */ `
  mutation TranslateJob($jobId: ID!, $language: String!) {
    translateJob(jobId: $jobId, language: $language) {
      jobId
      language
      text
    }
  }
`;

export const jobTranslationKey = (jobId: string, language: string) =>
  ['jobTranslation', jobId, language] as const;

/** The saved AI translation of the ad, or null. Only asked once you tap Translate. */
export function useJobTranslation(jobId: string, language: string, enabled: boolean) {
  return useQuery({
    enabled,
    queryKey: jobTranslationKey(jobId, language),
    queryFn: async () =>
      (
        await graphqlClient.request<{ jobTranslation: JobTranslation | null }>(JOB_TRANSLATION, {
          jobId,
          language,
        })
      ).jobTranslation,
    staleTime: Infinity,
  });
}

/** Translates the ad with your AI (or Gemini free), once; later taps read the saved text. */
export function useTranslateJob(jobId: string, language: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () =>
      (
        await graphqlClient.request<{ translateJob: JobTranslation }>(TRANSLATE_JOB, {
          jobId,
          language,
        })
      ).translateJob,
    onSuccess: (saved) => {
      queryClient.setQueryData(jobTranslationKey(jobId, language), saved);
    },
  });
}

/** Google Translate takes this much text in a link; the rest of a long ad is left out. */
export const TRANSLATE_LINK_CHARS = 1500;

/** "Open in Google Translate": the ad's text (its start, for long ads) in a link. */
export function googleTranslateUrl(text: string, language: string): string {
  const params = new URLSearchParams({
    sl: 'auto',
    tl: language,
    text: text.slice(0, TRANSLATE_LINK_CHARS),
    op: 'translate',
  });
  return `https://translate.google.com/?${params.toString()}`;
}

/** Whether the ad is already in the app's language, so Translate has nothing to do. */
export function sameLanguage(adLanguage: string | null | undefined, appLanguage: string): boolean {
  return (adLanguage ?? '').toLowerCase().slice(0, 2) === appLanguage.toLowerCase().slice(0, 2);
}
