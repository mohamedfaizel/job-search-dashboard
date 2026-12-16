/**
 * My Jobs' title chips live in one search text, joined with commas ("frontend, react"). The API
 * splits it again and finds jobs that match any chip, so web and phone share one simple filter.
 */

/** The chips in a search text: trimmed, no empty ones, no doubles (case ignored). */
export function chipsOf(search: string | undefined): string[] {
  const seen = new Set<string>();
  const chips: string[] = [];
  for (const part of (search ?? '').split(',')) {
    const chip = part.trim();
    if (!chip || seen.has(chip.toLowerCase())) continue;
    seen.add(chip.toLowerCase());
    chips.push(chip);
  }
  return chips;
}

/** The search text for a list of chips. */
export const searchOf = (chips: string[]): string => chipsOf(chips.join(',')).join(', ');

/** The search with more chips added (typed text can hold several, split at commas). */
export const addChips = (search: string | undefined, text: string): string =>
  searchOf([...chipsOf(search), ...chipsOf(text)]);

/** The search without one chip. */
export const removeChip = (search: string | undefined, chip: string): string =>
  searchOf(chipsOf(search).filter((value) => value.toLowerCase() !== chip.toLowerCase()));
