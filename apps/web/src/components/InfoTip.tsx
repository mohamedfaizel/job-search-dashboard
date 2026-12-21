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
 * Every info icon in the app is the same gold ⓘ with no border, so people learn one sign.
 */
export function InfoTip({
  label,
  text,
  light = false,
}: {
  label: string;
  text: string;
  /** Shows the text on a white card (longer explanations) instead of the black tip. */
  light?: boolean;
}) {
  const tipId = useId();
  const show = useTip<HTMLSpanElement>();
  const colour = 'text-amber-600 group-hover/btn:text-amber-700';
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
      <FloatTip id={tipId} open={show.open} anchor={show.anchor} wrap light={light}>
        {text}
      </FloatTip>
    </span>
  );
}
