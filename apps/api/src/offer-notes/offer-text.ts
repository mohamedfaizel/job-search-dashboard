import type { SalaryRange } from '../salary/salary';

/** Where an offer sits in the market range: under the low end, under the middle, above it, or high. */
export type OfferPlace = 'LOW' | 'BELOW_MIDDLE' | 'ABOVE_MIDDLE' | 'HIGH';

/** Null when there is no amount or no range to compare with. */
export function placeOffer(
  amount: number | null,
  range: Pick<SalaryRange, 'low' | 'median' | 'high'>,
): OfferPlace | null {
  if (amount === null || range.median === null) return null;
  if (range.low !== null && amount < range.low) return 'LOW';
  if (amount < range.median) return 'BELOW_MIDDLE';
  if (range.high !== null && amount > range.high) return 'HIGH';
  return 'ABOVE_MIDDLE';
}

const money = (n: number | null, currency: string) =>
  n === null ? '' : `${n.toLocaleString('en-US')} ${currency}`;

/**
 * The free notes, when you have no AI key (or it failed): the market range, a number to ask for,
 * what to say, and what to ask for besides money. Plain Markdown in your language.
 */
export function fixedOfferNotes(range: SalaryRange, german: boolean): string {
  const hasRange = range.median !== null;
  const ask = money(range.ask, range.currency);
  if (german) {
    return [
      '## Deine Zahlen',
      hasRange
        ? `Marktspanne: ${money(range.low, range.currency)} bis ${money(range.high, range.currency)}, Mitte ${money(range.median, range.currency)}.`
        : 'Für diese Stelle gibt es in deiner Jobliste noch keine Gehaltsdaten.',
      ask ? `Frag nach etwa ${ask}.` : '',
      '',
      '## Was du sagen kannst',
      '„Vielen Dank für das Angebot, ich freue mich sehr. Nach dem Markt für diese Rolle und meiner Erfahrung hatte ich an etwas mehr gedacht. Ist da noch Spielraum?“',
      '',
      '## Wenn sie beim Gehalt nicht höher gehen',
      '- Ein Bonus zum Start',
      '- Eine Woche mehr Urlaub',
      '- Mehr Tage im Homeoffice',
      '- Ein Budget für Weiterbildung',
      '- Ein Gehaltsgespräch nach 6 Monaten',
    ]
      .filter((line, i, all) => line !== '' || all[i - 1] !== '')
      .join('\n');
  }
  return [
    '## Your numbers',
    hasRange
      ? `Market range: ${money(range.low, range.currency)} to ${money(range.high, range.currency)}, middle ${money(range.median, range.currency)}.`
      : 'Your job list has no salary data for this role yet.',
    ask ? `Ask for about ${ask}.` : '',
    '',
    '## What to say',
    '"Thank you for the offer, I am really excited. Based on the market for this role and my experience, I was hoping for a little more. Is there room to move?"',
    '',
    "## If they can't pay more",
    '- A signing bonus',
    '- One more week of holiday',
    '- More remote days',
    '- A learning budget',
    '- A salary review after 6 months',
  ]
    .filter((line, i, all) => line !== '' || all[i - 1] !== '')
    .join('\n');
}

/** The AI's notes, trimmed and kept to a sensible length. Null when nothing usable came back. */
export function cleanNotes(text: string): string | null {
  const notes = text.trim();
  return notes.length < 80 ? null : notes.slice(0, 12_000);
}
