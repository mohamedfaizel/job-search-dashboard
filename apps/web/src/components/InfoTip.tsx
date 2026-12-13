import { Info } from 'lucide-react';
import { useId } from 'react';
import { Icon } from './Icon';

/**
 * A small info icon that shows its text on hover and on keyboard focus: details that would make a
 * form long stay one tap or hover away. Screen readers read the text as the button's description.
 * The tip is display:none until shown, so a hidden tip near the screen edge can't widen the page.
 * The button is 24px to tap (WCAG 2.2 target size); the icon you see stays 16px, and the
 * negative margin keeps the line from growing.
 * It uses a named group (`group/tip`), so a parent that is also a `group` (like a <details> fold)
 * can't open it when you hover or type in a field next to it.
 * `tone="gold"` makes it stand out, for a note about the row itself (such as a job still waiting
 * for its full ad).
 */
export function InfoTip({
  label,
  text,
  tone = 'plain',
}: {
  label: string;
  text: string;
  tone?: 'plain' | 'gold';
}) {
  const tipId = useId();
  const colour =
    tone === 'gold'
      ? 'text-amber-600 group-hover/btn:text-amber-700'
      : 'text-slate-500 group-hover/btn:text-slate-700';
  return (
    <span className="group/tip relative inline-flex align-middle">
      <button
        type="button"
        aria-label={label}
        aria-describedby={tipId}
        className="group/btn -m-1 inline-flex h-6 w-6 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-brand-500"
      >
        <Icon icon={Info} className={colour} />
      </button>
      <span
        id={tipId}
        role="tooltip"
        className="pointer-events-none absolute top-full left-1/2 z-20 mt-1 hidden w-64 max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded bg-slate-900 px-2.5 py-1.5 text-xs font-normal text-white shadow group-focus-within/tip:block group-hover/tip:block"
      >
        {text}
      </span>
    </span>
  );
}
