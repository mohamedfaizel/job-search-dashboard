import { WORLD_COUNTRIES } from './world-countries';

/** The countries JobHunter suggests, in its own order: [2-letter code, name]. */
const COUNTRIES: readonly (readonly [string, string])[] = [
  ['US', 'United States'],
  ['GB', 'United Kingdom'],
  ['CA', 'Canada'],
  ['AU', 'Australia'],
  ['IE', 'Ireland'],
  ['NZ', 'New Zealand'],
  ['IN', 'India'],
  ['SG', 'Singapore'],
  ['HK', 'Hong Kong SAR'],
  ['PH', 'Philippines'],
  ['MY', 'Malaysia'],
  ['ID', 'Indonesia'],
  ['JP', 'Japan'],
  ['KR', 'South Korea'],
  ['AE', 'United Arab Emirates'],
  ['IL', 'Israel'],
  ['SA', 'Saudi Arabia'],
  ['QA', 'Qatar'],
  ['KW', 'Kuwait'],
  ['BH', 'Bahrain'],
  ['OM', 'Oman'],
  ['EG', 'Egypt'],
  ['TR', 'Turkey'],
  ['JO', 'Jordan'],
  ['LB', 'Lebanon'],
  ['PK', 'Pakistan'],
  ['MA', 'Morocco'],
  ['TN', 'Tunisia'],
  ['IQ', 'Iraq'],
  ['DZ', 'Algeria'],
  ['DE', 'Germany'],
  ['FR', 'France'],
  ['NL', 'Netherlands'],
  ['BE', 'Belgium'],
  ['ES', 'Spain'],
  ['IT', 'Italy'],
  ['CH', 'Switzerland'],
  ['AT', 'Austria'],
  ['LU', 'Luxembourg'],
  ['SE', 'Sweden'],
  ['DK', 'Denmark'],
  ['NO', 'Norway'],
  ['PL', 'Poland'],
  ['BR', 'Brazil'],
  ['MX', 'Mexico'],
  ['ZA', 'South Africa'],
];

// JobHunter's own names win ("Hong Kong SAR"); every other country keeps its English name.
const NAMES = new Map([...WORLD_COUNTRIES, ...COUNTRIES]);

/**
 * "DE" → "Germany" / "Deutschland". English keeps JobHunter's names; other languages get the
 * browser's. Where the engine has no Intl.DisplayNames (the phone), the English name is used. A
 * code nobody knows stays as it is. Shared by the website and the phone.
 */
export function countryName(code: string, locale = 'en'): string {
  const upper = code.toUpperCase();
  const listed = locale === 'en' ? NAMES.get(upper) : undefined;
  if (listed) return listed;
  try {
    return new Intl.DisplayNames([locale], { type: 'region' }).of(upper) ?? upper;
  } catch {
    return NAMES.get(upper) ?? upper;
  }
}

/** JobHunter's countries in its own order, named in your language. */
export function countriesIn(locale: string): (readonly [string, string])[] {
  return COUNTRIES.map(([code]) => [code, countryName(code, locale)] as const);
}

/** Every country in the world, named in your language and sorted A to Z by that name. */
export function allCountriesIn(locale: string): (readonly [string, string])[] {
  return WORLD_COUNTRIES.map(([code]) => [code, countryName(code, locale)] as const).sort((a, b) =>
    a[1].localeCompare(b[1], locale),
  );
}
