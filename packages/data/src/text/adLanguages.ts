/**
 * The languages "Language of the ad" offers in Find jobs. These are the ones our language check
 * reads well; JobsPipe can filter by any of them, the other boards are filtered after reading.
 */
export const AD_LANGUAGES = ['en', 'de', 'fr', 'es', 'it', 'nl', 'pl', 'pt', 'sv', 'da'] as const;

/**
 * Each language's name in English and German. Written out, because the phone's JavaScript
 * engine has no Intl.DisplayNames.
 */
const NAMES: Record<string, { en: string; de: string }> = {
  en: { en: 'English', de: 'Englisch' },
  de: { en: 'German', de: 'Deutsch' },
  fr: { en: 'French', de: 'Französisch' },
  es: { en: 'Spanish', de: 'Spanisch' },
  it: { en: 'Italian', de: 'Italienisch' },
  nl: { en: 'Dutch', de: 'Niederländisch' },
  pl: { en: 'Polish', de: 'Polnisch' },
  pt: { en: 'Portuguese', de: 'Portugiesisch' },
  sv: { en: 'Swedish', de: 'Schwedisch' },
  da: { en: 'Danish', de: 'Dänisch' },
};

/** "de" → "German" / "Deutsch". A code we don't list stays as it is, in capitals. */
export function adLanguageName(code: string, locale = 'en'): string {
  const names = NAMES[code.toLowerCase()];
  if (!names) return code.toUpperCase();
  return locale === 'de' ? names.de : names.en;
}

/**
 * The language codes your profile lines name, e.g. ["German A2", "English C1"] → ["en", "de"].
 * They go first in the list, since those are the ads you can apply to.
 */
export function profileLanguageCodes(lines: readonly string[]): string[] {
  const words = lines.flatMap((line) => line.toLowerCase().split(/[^\p{L}]+/u));
  return AD_LANGUAGES.filter((code) => {
    const names = NAMES[code];
    return names !== undefined && [names.en, names.de].some((n) => words.includes(n.toLowerCase()));
  });
}
