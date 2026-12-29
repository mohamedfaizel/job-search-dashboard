'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { needlessTip } from '../lib/needless-tip';
import { announceTip, FloatTip, useOneTip } from './FloatTip';

/** The attribute a `title` moves to, so the browser's own grey tooltip never shows. */
const TIP_ATTR = 'data-tip';
const TIP_ID = 'app-tip';

/** The element under the pointer (or with focus) that has a tooltip text, if any. */
export function tipOwner(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  const owner = target.closest<HTMLElement>(`[title]:not(svg *):not(iframe), [${TIP_ATTR}]`);
  if (!owner || owner.closest('[data-no-tip]')) return null;
  return owner;
}

/** Marks a tip that only shows when the text is cut off (a long title in a narrow cell). */
export const CUT_ONLY = 'data-tip-cut';

/** Whether an element's text is cut off: wider or taller than the room it has. */
export function isCut(owner: HTMLElement): boolean {
  return owner.scrollWidth > owner.clientWidth || owner.scrollHeight > owner.clientHeight;
}

/**
 * Moves the element's `title` into data-tip and returns the text. An element whose only name
 * was its title (an icon button) gets it as aria-label, so screen readers still read it.
 */
export function takeTitle(owner: HTMLElement): string {
  const title = owner.getAttribute('title');
  if (title !== null) {
    owner.removeAttribute('title');
    owner.setAttribute(TIP_ATTR, title);
    const named =
      owner.hasAttribute('aria-label') ||
      owner.hasAttribute('aria-labelledby') ||
      owner.textContent.trim() !== '';
    if (!named && title.trim()) owner.setAttribute('aria-label', title);
  }
  return owner.getAttribute(TIP_ATTR) ?? '';
}

/**
 * One tooltip for every `title` in the app (over 300 of them): instead of the browser's slow
 * grey box, the app's own white tip shows next to the element, inside the screen. The page
 * keeps writing plain `title=`; this listens once on the whole document. Inside an open
 * dialog the tip is drawn in the dialog, since a dialog sits above everything else.
 */
export function GlobalTips() {
  const anchor = useRef<HTMLElement | null>(null);
  const [tip, setTip] = useState<{ text: string; root: HTMLElement; n: number } | null>(null);
  const count = useRef(0);
  const closeTip = useCallback(() => {
    anchor.current = null;
    setTip(null);
  }, []);
  // Another tip opening closes this one; clicks are handled below.
  useOneTip(TIP_ID, tip !== null, closeTip, false);

  useEffect(() => {
    const show = (event: Event) => {
      const owner = tipOwner(event.target);
      if (!owner || owner === anchor.current) return;
      const text = takeTitle(owner);
      if (!text.trim()) return;
      // The whole text is already on screen: a tip would only repeat it.
      if (owner.hasAttribute(CUT_ONLY) && !isCut(owner)) return;
      if (!owner.hasAttribute(CUT_ONLY) && needlessTip(owner, text)) return;
      anchor.current = owner;
      owner.setAttribute('aria-describedby', TIP_ID);
      count.current += 1;
      announceTip(TIP_ID);
      setTip({ text, root: owner.closest('dialog') ?? document.body, n: count.current });
    };
    const hide = (event: Event) => {
      const owner = anchor.current;
      if (!owner) return;
      const next = (event as MouseEvent | FocusEvent).relatedTarget;
      if (next instanceof Node && owner.contains(next)) return;
      if (owner.getAttribute('aria-describedby') === TIP_ID) {
        owner.removeAttribute('aria-describedby');
      }
      anchor.current = null;
      setTip(null);
    };
    const close = () => {
      anchor.current = null;
      setTip(null);
    };
    document.addEventListener('mouseover', show);
    document.addEventListener('focusin', show);
    document.addEventListener('mouseout', hide);
    document.addEventListener('focusout', hide);
    // A click acts on the element: the tip has done its job.
    document.addEventListener('pointerdown', close);
    return () => {
      document.removeEventListener('mouseover', show);
      document.removeEventListener('focusin', show);
      document.removeEventListener('mouseout', hide);
      document.removeEventListener('focusout', hide);
      document.removeEventListener('pointerdown', close);
    };
  }, []);

  if (!tip) return null;
  return createPortal(
    // A new key for each element, so Floating UI measures the new one.
    <FloatTip key={tip.n} id={TIP_ID} open anchor={anchor} wrap prefer="above">
      {tip.text}
    </FloatTip>,
    tip.root,
  );
}
