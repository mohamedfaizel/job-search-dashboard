import type { ReactNode } from 'react';

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The text with every word from the job ad marked in gold, so you see which words were used. */
export function markTerms(text: string, terms: string[]): ReactNode[] {
  const words = terms.filter((t) => t.trim().length > 1).sort((a, b) => b.length - a.length);
  if (!words.length) return [text];
  const pattern = new RegExp(
    `(?<![\\p{L}\\p{N}])(${words.map(escape).join('|')})(?![\\p{L}\\p{N}])`,
    'giu',
  );
  return text.split(pattern).map((part, i) =>
    i % 2 === 1 ? (
      <mark key={i} className="rounded bg-amber-100 px-0.5 text-amber-950">
        {part}
      </mark>
    ) : (
      part
    ),
  );
}
