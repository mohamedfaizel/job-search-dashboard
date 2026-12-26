import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { graphqlClient } from './client';

export interface PhoneApp {
  /** The newest version that needs a fresh install, e.g. "0.3.0". Null when none is set. */
  latestVersion: string | null;
  downloadUrl: string | null;
}

const PHONE_APP = /* GraphQL */ `
  query PhoneApp {
    phoneApp {
      latestVersion
      downloadUrl
    }
  }
`;

/** The newest phone app the server knows about, for the "New app version" banner. */
export function usePhoneApp() {
  return useQuery({
    queryKey: ['phoneApp'],
    queryFn: async () => (await graphqlClient.request<{ phoneApp: PhoneApp }>(PHONE_APP)).phoneApp,
    staleTime: 60 * 60_000,
  });
}

/**
 * True when `latest` is a newer version than `current` ("0.10.0" > "0.9.2"). Missing parts
 * count as 0; anything that isn't numbers is never newer.
 */
export function isNewerVersion(latest: string | null, current: string | null): boolean {
  if (!latest || !current) return false;
  const parts = (v: string) => v.split('.').map(Number);
  const a = parts(latest);
  const b = parts(current);
  if ([...a, ...b].some((n) => !Number.isInteger(n))) return false;
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0);
    if (diff !== 0) return diff > 0;
  }
  return false;
}

export type PhonePlatform = 'ANDROID' | 'IOS';

/** One platform's download, for About us › Get the app and Admin › Phone app. */
export interface PhoneAppLink {
  version: string;
  url: string;
  /** A QR code of the link, as an SVG picture. */
  qrSvg: string;
  /** When an admin saved it; null = it comes from the server's .env. */
  savedAt: string | null;
}

export interface PhoneAppLinks {
  android: PhoneAppLink | null;
  ios: PhoneAppLink | null;
}

const LINK = 'version url qrSvg savedAt';
const LINKS = `android { ${LINK} } ios { ${LINK} }`;

const PHONE_APP_LINKS = /* GraphQL */ `
  query PhoneAppLinks {
    phoneApp {
      ${LINKS}
    }
  }
`;

const SET_PHONE_APP_LINK = /* GraphQL */ `
  mutation SetPhoneAppLink($input: SetPhoneAppLinkInput!) {
    setPhoneAppLink(input: $input) {
      ${LINKS}
    }
  }
`;

const CLEAR_PHONE_APP_LINK = /* GraphQL */ `
  mutation ClearPhoneAppLink($platform: PhonePlatform!) {
    clearPhoneAppLink(platform: $platform) {
      ${LINKS}
    }
  }
`;

export const phoneAppLinksKey = ['phoneAppLinks'] as const;

/** The Android and iPhone download links. Visitors may ask too (About us). */
export function usePhoneAppLinks() {
  return useQuery({
    queryKey: phoneAppLinksKey,
    queryFn: async () =>
      (await graphqlClient.request<{ phoneApp: PhoneAppLinks }>(PHONE_APP_LINKS)).phoneApp,
    staleTime: 5 * 60_000,
  });
}

/** After a save, the page takes the new links and the phone banner asks again. */
function useSaved() {
  const queryClient = useQueryClient();
  return async (links: PhoneAppLinks) => {
    queryClient.setQueryData(phoneAppLinksKey, links);
    await queryClient.invalidateQueries({ queryKey: ['phoneApp'] });
  };
}

/** Admin › Phone app: saves one platform's version and link. */
export function useSetPhoneAppLink() {
  const saved = useSaved();
  return useMutation({
    mutationFn: async (input: { platform: PhonePlatform; version: string; url: string }) =>
      (
        await graphqlClient.request<{ setPhoneAppLink: PhoneAppLinks }>(SET_PHONE_APP_LINK, {
          input,
        })
      ).setPhoneAppLink,
    onSuccess: saved,
  });
}

/** Admin › Phone app: clears one platform's link, so About us hides that download. */
export function useClearPhoneAppLink() {
  const saved = useSaved();
  return useMutation({
    mutationFn: async (platform: PhonePlatform) =>
      (
        await graphqlClient.request<{ clearPhoneAppLink: PhoneAppLinks }>(CLEAR_PHONE_APP_LINK, {
          platform,
        })
      ).clearPhoneAppLink,
    onSuccess: saved,
  });
}
