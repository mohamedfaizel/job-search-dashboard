import { useMyPoolKey } from './keyPool';
import { useMyApiKeys } from './settings';
import type { ApiKey, ApiKeyKind, ImportSource } from './types';

/** The sources as they are listed: those that need no key first. */
export const NO_KEY_SOURCES: readonly ImportSource[] = [
  'ARBEITSAGENTUR',
  'COMPANY_BOARDS',
  'ARBEITNOW',
];
/** The Jobs API first: it is the main source wherever it has jobs. */
export const KEY_SOURCES: readonly ImportSource[] = [
  'THEJOBSAPI',
  'JOBHUNTER',
  'JSEARCH',
  'ADZUNA',
];

/** The key each keyed source reads. */
const KEY_OF: Partial<Record<ImportSource, ApiKeyKind>> = {
  THEJOBSAPI: 'THEJOBSAPI',
  JOBHUNTER: 'JOBHUNTER',
  JSEARCH: 'JSEARCH',
  ADZUNA: 'ADZUNA',
};

/**
 * Whether a source can run for you: `free` needs no key, `mine` uses your saved key, `shared`
 * uses a key lent from the Key pool (JobsPipe only), `off` has no key yet.
 */
export type SourceStatus = 'free' | 'mine' | 'shared' | 'off';

/**
 * One source's status. `keys` is null while your keys load: then every source counts as usable,
 * so nothing greys out for a moment.
 */
export function sourceStatusOf(
  source: ImportSource,
  keys: Pick<ApiKey, 'kind'>[] | null,
  poolState: string | null,
): SourceStatus {
  const kind = KEY_OF[source];
  if (!kind) return 'free';
  if (!keys || keys.some((key) => key.kind === kind)) return 'mine';
  if (source === 'JOBHUNTER' && poolState === 'APPROVED') return 'shared';
  return 'off';
}

/** Each source's status, for the website's and the phone's Job Market. */
export function useSourceStatus() {
  const keys = useMyApiKeys();
  const pool = useMyPoolKey();
  const ready = keys.isSuccess && !pool.isPending;
  const status = (source: ImportSource): SourceStatus =>
    sourceStatusOf(source, keys.isSuccess ? keys.data : null, pool.data?.state ?? null);
  return { ready, status, keys: keys.data ?? [] };
}
