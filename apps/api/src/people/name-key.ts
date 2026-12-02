/** Words before a name that are not part of it: "Frau", "Herr", "Mr." ... and "Dr.", "Prof.". */
const HONORIFICS = /\b(?:frau|herrn?|mrs?|ms|dr|prof)\b\.?/giu;

const UMLAUTS: Record<string, string> = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' };

/**
 * The form of a name used to spot the same name twice: no "Frau", "Dr." or accents, lower case,
 * "Müller" = "Mueller". Two contacts with the same key are only shown as "possibly the same
 * person"; they are never merged by themselves.
 */
export function nameKey(name: string): string {
  return name
    .toLowerCase()
    .replace(HONORIFICS, ' ')
    .replace(/[äöüß]/g, (c) => UMLAUTS[c] ?? c)
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}
