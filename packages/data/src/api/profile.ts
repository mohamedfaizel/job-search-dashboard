import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { meKey } from './auth';
import type { UploadFile } from './client';
import { API_URL, apiErrorFrom, apiRoot, graphqlClient } from './client';
import { queryKeys } from './hooks';
import { jobInsightsPrefix } from './insights';
import {
  DELETE_LANGUAGE_RESUME,
  MY_PROFILE,
  SAVE_LANGUAGE_RESUME,
  TRANSLATION_PROMPT,
  UPDATE_PROFILE,
} from './operations';
import { matcherResumeKey } from './resumeMatcher';
import type { Profile, ProfileInput } from './types';

export const profileKey = ['profile'] as const;

/**
 * The languages a master resume can be in, by ISO 639-1 code. The API accepts the same list
 * (apps/api/src/profile/resumes.ts): add a language in both places.
 */
export const RESUME_LANGUAGES: Record<string, string> = {
  en: 'English',
  de: 'German',
  fr: 'French',
  es: 'Spanish',
  it: 'Italian',
  nl: 'Dutch',
  pt: 'Portuguese',
  pl: 'Polish',
};

/** The logged-in user's profile (empty until they save it). */
export function useMyProfile() {
  return useQuery({
    queryKey: profileKey,
    queryFn: async () => {
      const data = await graphqlClient.request<{ myProfile: Profile }>(MY_PROFILE);
      return data.myProfile;
    },
  });
}

/**
 * Everything My profile saves, taken from a loaded profile. The phone edits a few fields and
 * sends the rest back as it was, so nothing it doesn't show is lost.
 */
export function profileToInput(profile: Profile): ProfileInput {
  const skip = new Set<string>(NOT_PROFILE_INPUT);
  return Object.fromEntries(
    Object.entries(profile).filter(([key]) => !skip.has(key)),
  ) as ProfileInput;
}

/** The profile fields saved elsewhere (or never by the form): the ones ProfileInput leaves out. */
const NOT_PROFILE_INPUT = [
  'resumeFileName',
  'resumeText',
  'otherResumes',
  'updatedAt',
  'resumeSuggestions',
  'resumeReviewPrompt',
  'notifyNewMatches',
  'matchFitMin',
  'briefingOn',
  'briefingAt',
  'weeklyReport',
  'mailAutoStatus',
  'autoNoReply',
] as const satisfies readonly Exclude<keyof Profile, keyof ProfileInput>[];

export function useUpdateProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: ProfileInput) => {
      const data = await graphqlClient.request<{ updateProfile: Profile }>(UPDATE_PROFILE, {
        input,
      });
      return data.updateProfile;
    },
    onSuccess: (profile) => {
      queryClient.setQueryData(profileKey, profile);
      // A first and last name rename your account, which the header shows.
      void queryClient.invalidateQueries({ queryKey: meKey });
      // The resume text may have changed, and with it what each job says you're missing.
      void queryClient.invalidateQueries({ queryKey: jobInsightsPrefix });
      // ...and every job's Fit %.
      void queryClient.invalidateQueries({ queryKey: queryKeys.jobs });
    },
  });
}

/** The upload endpoint sits next to /graphql on the same server. */
export const RESUME_UPLOAD_URL = `${API_URL.replace(/\/graphql\/?$/, '')}/profile/resume`;

/** Sends a resume file as multipart/form-data and returns the updated profile. */
async function uploadResumeFile(path: string, file: UploadFile): Promise<Profile> {
  const body = new FormData();
  // The phone's { uri, name, type } isn't a Blob to TypeScript, but React Native sends it as one.
  body.append('file', file as Blob);
  const url = `${apiRoot()}/profile/resume${path}`;
  // No Content-Type header: the browser sets it, with the boundary between the parts.
  const res = await fetch(url, { method: 'POST', body, credentials: 'include' });
  const json = (await res.json().catch(() => null)) as Profile | null;
  if (!res.ok) throw apiErrorFrom(json, `Upload failed (${String(res.status)})`);
  return json as Profile;
}

/**
 * Sends a PDF or Word file as multipart/form-data. The API reads the text out of it and
 * saves that as the master resume.
 */
export function useUploadResume() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (file: UploadFile) => uploadResumeFile('', file),
    onSuccess: (profile) => {
      queryClient.setQueryData(profileKey, profile);
      // A new file makes Resume-Matcher's copy out of date.
      void queryClient.invalidateQueries({ queryKey: matcherResumeKey });
      void queryClient.invalidateQueries({ queryKey: jobInsightsPrefix });
      void queryClient.invalidateQueries({ queryKey: queryKeys.jobs });
      void queryClient.invalidateQueries({ queryKey: WORD_TEMPLATE_KEY });
      // "My resume" takes its look from the new file.
      void queryClient.invalidateQueries({ queryKey: STYLE_KEY });
    },
  });
}

/**
 * A Word master resume can be your resume template, so the template list changes with it.
 * Same as documentTemplatesKey in documents.ts, written out to avoid an import cycle.
 */
const WORD_TEMPLATE_KEY = ['documentTemplates'];
/** Same as documentStyleKey in documents.ts. */
const STYLE_KEY = ['documentStyle'];

/** What changes when a resume in another language is saved or deleted. */
function refreshAfterLanguageResume(queryClient: ReturnType<typeof useQueryClient>) {
  return (profile: Profile) => {
    queryClient.setQueryData(profileKey, profile);
    // Jobs in that language are now checked against it.
    void queryClient.invalidateQueries({ queryKey: jobInsightsPrefix });
    void queryClient.invalidateQueries({ queryKey: queryKeys.jobs });
    void queryClient.invalidateQueries({ queryKey: WORD_TEMPLATE_KEY });
  };
}

/** Saves pasted text as your master resume in another language, e.g. "de". */
export function useSaveLanguageResume() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (vars: { language: string; text: string }) => {
      const data = await graphqlClient.request<{ saveLanguageResume: Profile }>(
        SAVE_LANGUAGE_RESUME,
        vars,
      );
      return data.saveLanguageResume;
    },
    onSuccess: refreshAfterLanguageResume(queryClient),
  });
}

/** Uploads a PDF or Word file as your master resume in another language. */
export function useUploadLanguageResume() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: { language: string; file: UploadFile }) =>
      uploadResumeFile(`/${encodeURIComponent(vars.language)}`, vars.file),
    onSuccess: refreshAfterLanguageResume(queryClient),
  });
}

export function useDeleteLanguageResume() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (language: string) => {
      const data = await graphqlClient.request<{ deleteLanguageResume: Profile }>(
        DELETE_LANGUAGE_RESUME,
        { language },
      );
      return data.deleteLanguageResume;
    },
    onSuccess: refreshAfterLanguageResume(queryClient),
  });
}

/**
 * A Claude prompt that translates your master resume into `language`. Fetched when you ask for
 * it (enabled: false until refetch), since it is only needed when you copy it.
 */
export function useTranslationPrompt(language: string) {
  return useQuery({
    queryKey: [...profileKey, 'translation', language],
    queryFn: async () => {
      const data = await graphqlClient.request<{ translationPrompt: string }>(TRANSLATION_PROMPT, {
        language,
      });
      return data.translationPrompt;
    },
    enabled: false,
  });
}
