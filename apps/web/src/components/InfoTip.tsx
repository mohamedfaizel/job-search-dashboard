import { Info } from 'lucide-react';
import { useId } from 'react';
import { FloatTip, useTip } from './FloatTip';
import { Icon } from './Icon';

/**
 * A small info icon that shows its text on hover and on keyboard focus: details that would make a
 * form long stay one tap or hover away. Screen readers read the text as the button's description.
 * The tip floats above the page and stays inside the screen (FloatTip), so it can't widen it.
 * The button is 24px to tap (WCAG 2.2 target size); the icon you see stays 16px, and the
 * negative margin keeps the line from growing.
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
  const show = useTip<HTMLSpanElement>();
  const colour =
    tone === 'gold'
      ? 'text-amber-600 group-hover/btn:text-amber-700'
      : 'text-slate-500 group-hover/btn:text-slate-700';
  return (
    <span {...show.on} className="relative inline-flex align-middle">
      <button
        type="button"
        aria-label={label}
        aria-describedby={tipId}
        className="group/btn -m-1 inline-flex h-6 w-6 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-brand-500"
      >
        <Icon icon={Info} className={colour} />
      </button>
      <FloatTip id={tipId} open={show.open} anchor={show.anchor} wrap>
        {text}
      </FloatTip>
    </span>
  );
}
