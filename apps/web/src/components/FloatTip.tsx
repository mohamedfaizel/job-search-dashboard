import {
  arrow,
  autoUpdate,
  flip,
  FloatingArrow,
  offset,
  shift,
  useFloating,
} from '@floating-ui/react';
import type { FocusEvent, ReactNode } from 'react';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';

/** Space kept between a tooltip and the screen's edge, and between it and its button. */
export const EDGE = 8;
const GAP = 8;
/** The short tip's colour, also used for its arrow. */
const TIP_FILL = '#111111';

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
 * The app's short tooltip: black, rounded, with a small arrow that points at its button.
 * Floating UI places it: next to the button, flipped to the other side when there is no room,
 * and moved in from the screen's edges, so it is never cut off and never makes the page wider.
 * It follows the button while the page scrolls. It stays in the page (hidden until shown), so
 * screen readers read it as the button's description.
 */
export function FloatTip({
  id,
  open,
  anchor,
  children,
  wrap = false,
  light = false,
  prefer = 'below',
}: {
  id: string;
  open: boolean;
  anchor: { current: HTMLElement | null };
  children: ReactNode;
  /** Long text: up to 16rem wide, on several lines. Short text stays on one line. */
  wrap?: boolean;
  /** A white card with a gold top edge, for a longer explanation. */
  light?: boolean;
  prefer?: 'above' | 'below';
}) {
  // State, not a ref: Floating UI reads the arrow while it renders.
  const [arrowEl, setArrowEl] = useState<SVGSVGElement | null>(null);
  const { refs, floatingStyles, context, update } = useFloating({
    open,
    placement: prefer === 'above' ? 'top' : 'bottom',
    // Fixed: a tip inside a scrolling table or a sliding panel is never clipped by it.
    strategy: 'fixed',
    whileElementsMounted: autoUpdate,
    middleware: [
      offset(GAP),
      flip({ padding: EDGE }),
      shift({ padding: EDGE }),
      arrow({ element: arrowEl, padding: 6 }),
    ],
  });

  const setFloating = useCallback(
    (node: HTMLElement | null) => {
      refs.setFloating(node);
    },
    [refs],
  );
  // The button is owned by the caller (useTip), so it is handed to Floating UI each time the tip
  // opens: the button's ref is only set after this part first renders, as it sits inside it.
  useLayoutEffect(() => {
    if (!open) return;
    refs.setReference(anchor.current);
    update();
  }, [open, anchor, refs, update]);

  return (
    <span
      id={id}
      ref={setFloating}
      role="tooltip"
      style={floatingStyles}
      className={`pointer-events-none z-[70] w-max rounded-lg px-2.5 py-1.5 text-xs font-semibold shadow-lg ${
        light
          ? 'border border-t-4 border-slate-200 border-t-brand-400 bg-white text-slate-800'
          : 'bg-[#111] text-white'
      } ${
        wrap ? 'max-w-[min(16rem,calc(100vw-1rem))] font-normal' : 'max-w-[calc(100vw-1rem)]'
      } ${open ? 'block' : 'hidden'}`}
    >
      {children}
      <FloatingArrow
        ref={setArrowEl}
        context={context}
        fill={light ? 'white' : TIP_FILL}
        width={10}
        height={5}
      />
    </span>
  );
}
