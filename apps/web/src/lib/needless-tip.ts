/** Words only: "Save the search…" and "save the search" read the same. */
const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/**
 * Whether a tooltip would tell nothing new, so it is better left out:
 * - the element already shows the same words (a menu link "Tracker" with the tip "Tracker"), or
 * - it is a ✕ close button: everyone knows the ✕.
 * Icon buttons and short labels with more to say keep their tips.
 */
export function needlessTip(owner: Element, tip: string): boolean {
  const text = plain(owner.textContent);
  if (text !== '' && text === plain(tip)) return true;
  return text === '' && owner.querySelector('svg.lucide-x') !== null;
}
