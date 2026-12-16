import type { CSSProperties, FocusEvent, ReactNode } from 'react';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';

/** Space kept between a tooltip and the screen's edge, and between it and its button. */
const EDGE = 8;
const GAP = 6;

/**
 * Where a tooltip goes: centred on its button, moved in so it stays fully on the screen, and
 * below the button unless there is only room above. Pure, so it is easy to test.
 */
export function placeTip(
  anchor: { left: number; top: number; bottom: number; width: number },
  tip: { width: number; height: number },
  screen: { width: number; height: number },
  prefer: 'above' | 'below' = 'below',
): { left: number; top: number } {
  const width = Math.min(tip.width, screen.width - 2 * EDGE);
  const centred = anchor.left + anchor.width / 2 - width / 2;
  const left = Math.max(EDGE, Math.min(centred, screen.width - width - EDGE));
  const fitsBelow = anchor.bottom + GAP + tip.height <= screen.height - EDGE;
  const fitsAbove = anchor.top - GAP - tip.height >= EDGE;
  const below = prefer === 'below' ? fitsBelow || !fitsAbove : !fitsAbove && fitsBelow;
  return { left, top: below ? anchor.bottom + GAP : anchor.top - GAP - tip.height };
}

/**
 * Shows a tooltip while the pointer is on its button or the button has focus (a tap on a phone).
 * Spread `on` on the element that owns the tooltip.
 */
export function useTip<T extends HTMLElement>() {
  const anchor = useRef<T>(null);
  const [open, setOpen] = useState(false);
  const show = useCallback(() => {
    setOpen(true);
  }, []);
  const hide = useCallback(() => {
    setOpen(false);
  }, []);
  return {
    anchor,
    open,
    on: {
      ref: anchor,
      onMouseEnter: show,
      onMouseLeave: hide,
      onFocus: show,
      onBlur: (event: FocusEvent) => {
        // Focus moving inside (the button within an InfoTip) keeps it open.
        if (!event.currentTarget.contains(event.relatedTarget)) hide();
      },
    },
  };
}

/**
 * The app's tooltip. It floats above the page (position: fixed) and is moved in from the screen's
 * edges, so it is never cut off and can never make the page wider or scroll sideways. It is in
 * the page all the time (hidden until shown), so screen readers read it as the description.
 */
export function FloatTip({
  id,
  open,
  anchor,
  children,
  wrap = false,
  prefer = 'below',
}: {
  id: string;
  open: boolean;
  anchor: { current: HTMLElement | null };
  children: ReactNode;
  /** Long text: up to 16rem wide, on several lines. Short text stays on one line. */
  wrap?: boolean;
  prefer?: 'above' | 'below';
}) {
  const tip = useRef<HTMLSpanElement>(null);
  const [style, setStyle] = useState<CSSProperties>({ left: 0, top: 0, visibility: 'hidden' });

  useLayoutEffect(() => {
    const box = tip.current;
    const owner = anchor.current;
    if (!open || !box || !owner) return;
    // A parent with a transform (a sliding panel) moves "fixed" too: measure where 0,0 lands.
    box.style.left = '0px';
    box.style.top = '0px';
    const origin = box.getBoundingClientRect();
    const place = placeTip(
      owner.getBoundingClientRect(),
      { width: origin.width, height: origin.height },
      { width: window.innerWidth, height: window.innerHeight },
      prefer,
    );
    setStyle({ left: place.left - origin.left, top: place.top - origin.top });
  }, [open, anchor, prefer, children]);

  return (
    <span
      id={id}
      ref={tip}
      role="tooltip"
      style={open ? style : undefined}
      className={`pointer-events-none fixed z-[70] w-max rounded bg-slate-900 px-2 py-1 text-xs font-semibold text-white shadow ${
        wrap ? 'max-w-[min(16rem,calc(100vw-1rem))] font-normal' : 'max-w-[calc(100vw-1rem)]'
      } ${open ? 'block' : 'hidden'}`}
    >
      {children}
    </span>
  );
}
