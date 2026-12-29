'use client';

import type { FocusEvent, MouseEvent, ReactElement, Ref } from 'react';
import { cloneElement, useCallback, useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { needlessTip } from '../lib/needless-tip';
import { announceTip, FloatTip, useOneTip } from './FloatTip';

/** The props Tip adds to its child: any plain element (button, link, span…) has them. */
interface TipChildProps {
  ref?: Ref<HTMLElement>;
  onMouseEnter?: (event: MouseEvent<HTMLElement>) => void;
  onMouseLeave?: (event: MouseEvent<HTMLElement>) => void;
  onFocus?: (event: FocusEvent<HTMLElement>) => void;
  onBlur?: (event: FocusEvent<HTMLElement>) => void;
  'aria-describedby'?: string | undefined;
}

/** Calls the child's own handler first, then the tip's. */
function both<E>(own: ((event: E) => void) | undefined, tip: (event: E) => void) {
  return (event: E) => {
    own?.(event);
    tip(event);
  };
}

/** Sets the child's own ref (a callback or an object) and the tip's. */
function setRef(own: Ref<HTMLElement> | undefined, node: HTMLElement | null) {
  if (typeof own === 'function') own(node);
  else if (own) own.current = node;
}

/**
 * The app's short tooltip on any element: `<Tip text="Hide this job"><button …/></Tip>`. It
 * replaces the plain `title=`: the app's white tip shows on hover and on keyboard focus, sits inside the
 * screen, and screen readers read it as the element's description. An element with no name of
 * its own (an icon button) gets the text as its name too.
 */
export function Tip({
  text,
  children,
  prefer = 'above',
}: {
  /** No text: the child shows as it is, with no tip. */
  text: string | null | undefined;
  children: ReactElement<TipChildProps>;
  prefer?: 'above' | 'below';
}) {
  const id = useId();
  const [anchor, setAnchorEl] = useState<HTMLElement | null>(null);
  // Where the open tip is drawn; null while it is closed. Inside an open dialog the tip is drawn
  // in the dialog, which sits above the page.
  const [root, setRoot] = useState<HTMLElement | null>(null);
  const own = children.props;
  const ownRef = own.ref;
  const tip = text?.trim() ? text : '';
  const close = useCallback(() => {
    setRoot(null);
  }, []);
  useOneTip(id, root !== null, close);

  const setAnchor = useCallback(
    (node: HTMLElement | null) => {
      setAnchorEl(node);
      setRef(ownRef, node);
    },
    [ownRef],
  );

  // An icon-only element would have no name for screen readers: the tip becomes its name.
  useEffect(() => {
    const node = anchor;
    if (!node || !tip) return;
    const named =
      node.hasAttribute('aria-label') ||
      node.hasAttribute('aria-labelledby') ||
      node.textContent.trim() !== '';
    if (!named) node.setAttribute('aria-label', tip);
  }, [anchor, tip]);

  if (!tip) return children;
  const show = (event: MouseEvent<HTMLElement> | FocusEvent<HTMLElement>) => {
    // The same words as on the element, or a ✕: the tip would only repeat what is seen.
    if (needlessTip(event.currentTarget, tip)) return;
    announceTip(id);
    setRoot(event.currentTarget.closest('dialog') ?? document.body);
  };
  return (
    <>
      {cloneElement(children, {
        ref: setAnchor,
        onMouseEnter: both(own.onMouseEnter, show),
        onMouseLeave: both(own.onMouseLeave, () => {
          setRoot(null);
        }),
        onFocus: both(own.onFocus, show),
        onBlur: both(own.onBlur, (event: FocusEvent<HTMLElement>) => {
          // Focus moving to something inside the element keeps the tip open.
          if (!event.currentTarget.contains(event.relatedTarget)) setRoot(null);
        }),
        'aria-describedby': root
          ? [own['aria-describedby'], id].filter(Boolean).join(' ')
          : own['aria-describedby'],
      })}
      {root &&
        createPortal(
          <FloatTip id={id} open anchor={{ current: anchor }} wrap prefer={prefer}>
            {tip}
          </FloatTip>,
          root,
        )}
    </>
  );
}
