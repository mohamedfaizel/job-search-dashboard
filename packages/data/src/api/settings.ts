import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { meKey } from './auth';
import { graphqlClient } from './client';
import {
  DELETE_API_KEY,
  MY_API_KEYS,
  SAVE_API_KEY,
  SET_AI_BACKUP,
  SET_AI_PROVIDER,
  SET_API_KEY_LIMIT,
  SET_API_KEY_MODEL,
  SET_API_KEY_PAUSED,
  TEST_API_KEY,
  SET_BRIEFING,
  SET_WEEKLY_REPORT,
  SET_MAIL_AUTO_STATUS,
  UPDATE_NOTIFICATION_SETTINGS,
} from './operations';
import { profileKey } from './profile';
import type {
  ApiKey,
  ApiKeyKind,
  ApiKeyTest,
  NotificationSettingsInput,
  Profile,
  User,
} from './types';

export const apiKeysKey = ['settings', 'apiKeys'] as const;

/** Your saved keys (only their last 4 characters). */
export function useMyApiKeys() {
  return useQuery({
    queryKey: apiKeysKey,
    queryFn: async () =>
      (await graphqlClient.request<{ myApiKeys: ApiKey[] }>(MY_API_KEYS)).myApiKeys,
  });
}

export function useSaveApiKey() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { kind: ApiKeyKind; value: string; model?: string | null }) =>
      (await graphqlClient.request<{ saveApiKey: ApiKey }>(SAVE_API_KEY, { input })).saveApiKey,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: apiKeysKey }),
  });
}

export function useDeleteApiKey() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (kind: ApiKeyKind) => {
      await graphqlClient.request(DELETE_API_KEY, { kind });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: apiKeysKey }),
  });
}

/** Changes the AI model used with a saved key; null goes back to the default. */
export function useSetApiKeyModel() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { kind: ApiKeyKind; model: string | null }) =>
      (await graphqlClient.request<{ setApiKeyModel: ApiKey }>(SET_API_KEY_MODEL, input))
        .setApiKeyModel,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: apiKeysKey }),
  });
}

/**
 * Switches a job board's key off on My Jobs ("Find jobs" skips it) or on again. It shows at once
 * and goes back if saving fails.
 */
export function useSetApiKeyPaused() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { kind: ApiKeyKind; paused: boolean }) =>
      (
        await graphqlClient.request<{ setApiKeyPaused: Pick<ApiKey, 'kind' | 'paused'> }>(
          SET_API_KEY_PAUSED,
          input,
        )
      ).setApiKeyPaused,
    onMutate: async ({ kind, paused }) => {
      await queryClient.cancelQueries({ queryKey: apiKeysKey });
      const before = queryClient.getQueryData<ApiKey[]>(apiKeysKey);
      queryClient.setQueryData<ApiKey[]>(apiKeysKey, (keys) =>
        keys?.map((key) => (key.kind === kind ? { ...key, paused } : key)),
      );
      return { before };
    },
    onError: (_error, _input, context) => {
      queryClient.setQueryData(apiKeysKey, context?.before);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: apiKeysKey }),
  });
}

/**
 * Changes one AI setting on your user. It shows at once and goes back if saving fails, because
 * the copy-and-open buttons and the Settings switch follow it everywhere.
 */
function useAiSetting<K extends 'aiProvider' | 'aiBackup'>(
  field: K,
  save: (value: User[K]) => Promise<User>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: save,
    onMutate: (value: User[K]) => {
      const before = queryClient.getQueryData<User | null>(meKey);
      if (before) queryClient.setQueryData(meKey, { ...before, [field]: value });
      return { before };
    },
    onError: (_error, _value, context) => {
      if (context?.before) queryClient.setQueryData(meKey, context.before);
    },
    onSuccess: (user) => {
      queryClient.setQueryData(meKey, user);
    },
  });
}

/** Picks your AI: Claude, OpenAI, Gemini or Amazon Nova. */
export function useSetAiProvider() {
  return useAiSetting(
    'aiProvider',
    async (provider) =>
      (await graphqlClient.request<{ setAiProvider: User }>(SET_AI_PROVIDER, { provider }))
        .setAiProvider,
  );
}

/** Turns the backup AI on (Amazon Nova) or off (null). */
export function useSetAiBackup() {
  return useAiSetting(
    'aiBackup',
    async (provider) =>
      (await graphqlClient.request<{ setAiBackup: User }>(SET_AI_BACKUP, { provider })).setAiBackup,
  );
}

/**
 * Tries a saved key against its service: JobHunter with a one-job search (at most 1 credit),
 * Claude and OpenAI by listing their models (free).
 */
/** JSearch: the requests a month your plan allows. Null goes back to 200. */
export function useSetApiKeyLimit() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { kind: ApiKeyKind; limit: number | null }) =>
      (await graphqlClient.request<{ setApiKeyLimit: ApiKey }>(SET_API_KEY_LIMIT, { input }))
        .setApiKeyLimit,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: apiKeysKey }),
  });
}

export function useTestApiKey() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (kind: ApiKeyKind) =>
      (await graphqlClient.request<{ testApiKey: ApiKeyTest }>(TEST_API_KEY, { kind })).testApiKey,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: apiKeysKey }),
  });
}

/** Settings > Notifications: saved apart from the profile form. */
export function useUpdateNotificationSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: NotificationSettingsInput) =>
      (
        await graphqlClient.request<{ updateNotificationSettings: Profile }>(
          UPDATE_NOTIFICATION_SETTINGS,
          { input },
        )
      ).updateNotificationSettings,
    onSuccess: (profile) => {
      queryClient.setQueryData(profileKey, profile);
    },
  });
}

/** Settings > Notifications > Morning briefing: on or off, and its time. */
export function useSetBriefing() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { on: boolean; at: string }) =>
      (await graphqlClient.request<{ setBriefing: boolean }>(SET_BRIEFING, { input })).setBriefing,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: profileKey }),
  });
}

/** Settings > Notifications > Weekly report: on or off. */
export function useSetWeeklyReport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (on: boolean) =>
      (await graphqlClient.request<{ setWeeklyReport: boolean }>(SET_WEEKLY_REPORT, { on }))
        .setWeeklyReport,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: profileKey }),
  });
}

/** Settings > Gmail: clear emails move jobs by themselves (on) or only suggest (off). */
export function useSetMailAutoStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (on: boolean) =>
      (await graphqlClient.request<{ setMailAutoStatus: boolean }>(SET_MAIL_AUTO_STATUS, { on }))
        .setMailAutoStatus,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: profileKey }),
  });
}
