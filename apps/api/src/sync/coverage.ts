import { ADZUNA_COUNTRIES } from '../adzuna/adzuna';
import { ImportSource } from './import-source';

/**
 * The job boards that need no key only have jobs in Germany and the countries next to it. When
 * you search somewhere else (Bahrain), they are left out, so no German jobs land in your list.
 */
const NEARBY: Partial<Record<ImportSource, readonly string[]>> = {
  [ImportSource.ARBEITSAGENTUR]: ['DE'],
  [ImportSource.ARBEITNOW]: ['DE', 'AT', 'CH'],
};

/** Shown under the result when a no-key board was left out because of the country. */
export const NEARBY_ONLY_WARNING =
  'Searching without a key only covers Germany and nearby countries.';

/** Adzuna's code for a country: it says "gb" where everyone else says "uk". */
export function adzunaCode(country: string): string {
  const code = country.toLowerCase();
  return code === 'uk' ? 'gb' : code;
}

/** Whether a board has jobs in at least one of the countries. No country means anywhere. */
export function covers(source: ImportSource, countryCodes: readonly string[] | undefined): boolean {
  const codes = (countryCodes ?? []).map((code) => code.trim().toUpperCase()).filter(Boolean);
  if (codes.length === 0) return true;
  if (source === ImportSource.ADZUNA) {
    return codes.some((code) => (ADZUNA_COUNTRIES as readonly string[]).includes(adzunaCode(code)));
  }
  const nearby = NEARBY[source];
  return nearby ? codes.some((code) => nearby.includes(code)) : true;
}

/** The boards of a search split into those that cover its countries and those that don't. */
export function byCoverage(
  sources: readonly ImportSource[],
  countryCodes: readonly string[] | undefined,
): { run: ImportSource[]; nearbyLeftOut: boolean } {
  const run = sources.filter((source) => covers(source, countryCodes));
  const nearbyLeftOut = sources.some((source) => !run.includes(source) && source in NEARBY);
  return { run, nearbyLeftOut };
}
