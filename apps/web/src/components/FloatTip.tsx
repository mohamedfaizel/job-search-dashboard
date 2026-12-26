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
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

/** Space kept between a tooltip and the screen's edge, and between it and its button. */
export const EDGE = 8;
const GAP = 8;
/** The gold of the tip's top edge (brand-400), for its arrow. */
const GOLD = '#ffce00';

/** The event every tooltip sends when it opens, so the one that was open before closes. */
const OPEN_EVENT = 'app-tip-open';

/**
 * Tells every other tooltip to close: only one tip is ever on the screen. The inner one opens
 * last (the pointer enters the outer element first), so the tip closest to the pointer wins.
 */
export function announceTip(owner: string) {
  document.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: owner }));
}

/**
 * Closes this tooltip when another one opens, and when anything is clicked (the click acts on
 * the element, so its tip has done its job).
 */
export function useOneTip(owner: string, open: boolean, close: () => void, closeOnClick = true) {
  useEffect(() => {
    if (!open) return;
    const other = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== owner) close();
    };
    document.addEventListener(OPEN_EVENT, other);
    if (closeOnClick) document.addEventListener('pointerdown', close);
    return () => {
      document.removeEventListener(OPEN_EVENT, other);
      document.removeEventListener('pointerdown', close);
    };
  }, [owner, open, close, closeOnClick]);
}

/**
 * Shows a tooltip while the pointer is on its button or the button has focus (a tap on a phone).
 * Spread `on` on the element that owns the tooltip.
 */
export function useTip<T extends HTMLElement>() {
  const anchor = useRef<T>(null);
  const owner = useId();
  const [open, setOpen] = useState(false);
  const show = useCallback(() => {
    announceTip(owner);
    setOpen(true);
  }, [owner]);
  const hide = useCallback(() => {
    setOpen(false);
  }, []);
  useOneTip(owner, open, hide);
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
 * The app's short tooltip: white with a gold top edge and a small arrow that points at its
 * button. Every tooltip in the app has this one look (the guide cards too), so there is no
 * colour to choose.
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
      className={`pointer-events-none z-[70] w-max rounded-lg px-2.5 py-1.5 text-xs font-semibold shadow-lg border border-t-4 border-slate-200 border-t-brand-400 bg-white text-slate-800 ${
        wrap ? 'max-w-[min(16rem,calc(100vw-1rem))] font-normal' : 'max-w-[calc(100vw-1rem)]'
      } ${open ? 'block' : 'hidden'}`}
    >
      {children}
      <FloatingArrow
        ref={setArrowEl}
        context={context}
        // Under its button the arrow sits on the gold top edge, so it is gold too.
        fill={context.placement.startsWith('bottom') ? GOLD : 'white'}
        stroke={context.placement.startsWith('bottom') ? GOLD : '#e2e8f0'}
        strokeWidth={1}
        width={10}
        height={5}
      />
    </span>
  );
}
