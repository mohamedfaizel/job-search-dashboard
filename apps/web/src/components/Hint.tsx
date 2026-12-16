import type { ReactNode } from 'react';
import { useId } from 'react';
import { FloatTip, useTip } from './FloatTip';

/**
 * A short label with a tooltip on hover: "Queue ≥" shows "Jobs with this Fit % or more go to
 * your Apply queue." The tip is for the eye only; the field next to it carries the full name for
 * screen readers. It floats inside the screen (FloatTip), so it can't widen the page.
 */
export function Hint({
  tip,
  children,
}: {
  tip: string;
  children: ReactNode;
  /** Kept for older callers: the tip now places itself. */
  align?: 'left' | 'right';
}) {
  const id = useId();
  const show = useTip<HTMLSpanElement>();
  return (
    <span {...show.on} className="relative inline-flex cursor-help">
      {children}
      <span aria-hidden>
        <FloatTip id={id} open={show.open} anchor={show.anchor} wrap prefer="above">
          {tip}
        </FloatTip>
      </span>
    </span>
  );
}
