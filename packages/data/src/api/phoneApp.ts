import { useQuery } from '@tanstack/react-query';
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
