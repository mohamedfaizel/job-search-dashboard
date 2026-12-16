/** The app languages a job ad can be translated into. */
export const TRANSLATE_LANGUAGES = ['en', 'de'] as const;
export type TranslateLanguage = (typeof TRANSLATE_LANGUAGES)[number];

/** Long ads are cut here, so one translation can't cost a lot. */
export const MAX_AD_CHARS = 12_000;

/** AI translations one user can ask for in a day (saved ones don't count again). */
export const DAILY_TRANSLATIONS = 30;

const NAMES: Record<TranslateLanguage, string> = { en: 'English', de: 'German' };

export function isTranslateLanguage(value: string): value is TranslateLanguage {
  return (TRANSLATE_LANGUAGES as readonly string[]).includes(value);
}

/** The prompt: translate only, keep the layout, add nothing. */
export function translatePrompt(ad: string, language: TranslateLanguage): string {
  return [
    `Translate this job ad into ${NAMES[language]}.`,
    'Keep the line breaks, lists and headings as they are.',
    'Keep company names, product names, job titles in quotes, URLs and email addresses unchanged.',
    'Do not add, remove, shorten or explain anything.',
    'Answer with the translated text only.',
    '',
    '<job_ad>',
    ad.slice(0, MAX_AD_CHARS),
    '</job_ad>',
  ].join('\n');
}

/** Drops a code fence or the ad tags if the AI wrapped its answer in them. */
export function cleanTranslation(text: string): string {
  return text
    .trim()
    .replace(/^```[a-z]*\n?/i, '')
    .replace(/\n?```$/, '')
    .replace(/^<job_ad>\n?/, '')
    .replace(/\n?<\/job_ad>$/, '')
    .trim();
}
