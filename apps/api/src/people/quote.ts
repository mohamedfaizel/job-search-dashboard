import { createHash } from 'node:crypto';

/** Spaces and line breaks of any kind count as one space when quotes are compared. */
function squash(text: string): string {
  return text.replace(/\s+/g, ' ').trim().toLowerCase();
}

/**
 * True when the quote really is in the source text. Every fact about a person must come with the
 * exact words it was read from; a quote that is not found (an AI that rephrased) is not kept.
 */
export function quoteFound(quote: string, source: string): boolean {
  const q = squash(quote);
  return q.length > 0 && squash(source).includes(q);
}

/** A short fixed-length key for a quote, so the same proof is never saved twice. */
export function quoteHash(quote: string): string {
  return createHash('sha256').update(squash(quote)).digest('hex').slice(0, 32);
}
