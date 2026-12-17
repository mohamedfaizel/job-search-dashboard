'use client';

import { useSearchParams } from 'next/navigation';
import { useState } from 'react';

/**
 * Follows the tab in the address while the page stays open. A link to the same page with
 * another tab (?tab=gmail from the set-up ring, a guide tooltip or a bell note) is a client-side
 * move in Next: the page is not built again, so the tab read on the first render would stay.
 * This picks the tab again whenever the address asks for a different one.
 */
export function useUrlTab<T extends string>(
  pick: (params: URLSearchParams) => T | null,
  onChange: (tab: T) => void,
): void {
  // Null outside Next's App Router (unit tests, Storybook): then only the first read counts.
  const params = useSearchParams() as URLSearchParams | null;
  const wanted = params ? pick(new URLSearchParams(params.toString())) : null;
  const [seen, setSeen] = useState(wanted);
  if (wanted !== seen) {
    // React allows this during render: it starts again at once with the new tab.
    setSeen(wanted);
    if (wanted !== null) onChange(wanted);
  }
}
