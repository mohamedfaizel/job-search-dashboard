'use client';

import {
  arrow,
  autoUpdate,
  flip,
  FloatingArrow,
  FloatingPortal,
  offset,
  safePolygon,
  shift,
  useDismiss,
  useFloating,
  useFocus,
  useHover,
  useInteractions,
  useRole,
} from '@floating-ui/react';
import type { AppPlace, GuideId } from '@jobsearch/data';
import {
  APP_PLACES,
  getErrorCode,
  guideForError,
  guideOf,
  KEY_SIGNUP,
  LINKS,
} from '@jobsearch/data';
import { ArrowRight, ExternalLink, Info } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { announceTip, EDGE, useOneTip } from './FloatTip';
import { Icon } from './Icon';
import type { QuickTab } from './quickPanelEvents';
import { openQuickPanel } from './quickPanelEvents';

/** Each place in the app, as a web address. The phone has its own list. */
export const PLACE_HREF: Record<AppPlace, string> = {
  keys: '/settings?tab=keys',
  google: '/settings?tab=gmail',
  account: '/settings?tab=account',
  personal: '/profile?tab=personal',
  applications: '/profile?tab=applications',
  achievements: '/profile?tab=achievements',
  never: '/profile?tab=never',
  stories: '/profile?tab=stories',
  templates: '/profile?tab=templates',
  resume: '/resume?tab=files',
  jobMarket: '/jobs',
  savedSearches: '/jobs',
  applyQueue: '/jobs',
  welcome: '/setup',
};

/** Places that are a tab of the Quick panel: the button opens it there, on any page. */
const PLACE_PANEL: Partial<Record<AppPlace, QuickTab>> = {
  savedSearches: 'saved',
  applyQueue: 'queue',
};

/** The web's name for each place ("Settings › API keys"), to fill into the guides' steps. */
export function usePlaceNames(): Record<AppPlace, string> {
  const t = useTranslations('GuidePlace');
  return useMemo(
    () =>
      Object.fromEntries(APP_PLACES.map((place) => [place, t(place)])) as Record<AppPlace, string>,
    [t],
  );
}

const GO =
  'inline-flex min-h-8 items-center gap-1 rounded-md bg-brand-400 px-2.5 py-1 text-xs font-semibold text-black hover:bg-brand-300 focus-visible:outline-2 focus-visible:outline-slate-900';
const GET =
  'inline-flex min-h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-slate-900';

/** A button to another site, in a new tab. */
function OutLink({ href, children }: { href: string; children: ReactNode }) {
  const t = useTranslations('Guide');
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={GET}>
      {children}
      <Icon icon={ExternalLink} size="xs" />
      <span className="sr-only"> {t('newTab')}</span>
    </a>
  );
}

/** The buttons of a guide: the place in the app, the site that gives the key, other sites. */
export function GuideActions({ id, onGo }: { id: GuideId; onGo?: (() => void) | undefined }) {
  const t = useTranslations('Guide');
  const places = usePlaceNames();
  const guide = guideOf(id);
  const { place, key, links = [] } = guide;
  const panel = place && PLACE_PANEL[place];
  const goText = place && (
    <>
      {t('go', { place: places[place] })}
      <Icon icon={ArrowRight} size="xs" />
    </>
  );
  return (
    <div className="flex flex-wrap gap-1.5">
      {place &&
        (panel ? (
          <button
            type="button"
            onClick={() => {
              onGo?.();
              openQuickPanel(panel);
            }}
            className={GO}
          >
            {goText}
          </button>
        ) : (
          <Link href={PLACE_HREF[place]} onClick={() => onGo?.()} className={GO}>
            {goText}
          </Link>
        ))}
      {key && <OutLink href={KEY_SIGNUP[key]}>{t(`get.${key}`)}</OutLink>}
      {links.map((link) => (
        <OutLink key={link} href={LINKS[link]}>
          {t(`link.${link}`)}
        </OutLink>
      ))}
    </div>
  );
}

/** A guide has up to 3 numbered steps: Guide.guides.<id>.s1, s2, s3. */
const STEPS = ['s1', 's2', 's3'] as const;

/** The card's inside: title, text, numbered steps and the buttons. */
export function GuideBody({
  id,
  onGo,
  showTitle = true,
  intro,
}: {
  id: GuideId;
  onGo?: (() => void) | undefined;
  showTitle?: boolean;
  /** The place's own short text, shown first (it used to be a second ⓘ next to this one). */
  intro?: string | undefined;
}) {
  const t = useTranslations(`Guide.guides.${id}`);
  const places = usePlaceNames();
  const steps = STEPS.filter((step) => t.has(step)).map((step) => t(step, places));
  return (
    <>
      {showTitle && <p className="mb-1 text-[13px] font-semibold text-slate-900">{t('title')}</p>}
      {intro && <p className="mb-1.5 text-slate-800">{intro}</p>}
      {/* The guide's own line is left out when the place's text already says it. */}
      {!intro?.includes(t('text', places)) && <p className="text-slate-700">{t('text', places)}</p>}
      {steps.length > 0 && (
        <ol className="my-1.5 list-decimal space-y-0.5 pl-4 text-slate-700">
          {steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      )}
      <div className="mt-2">
        <GuideActions id={id} onGo={onGo} />
      </div>
    </>
  );
}

/**
 * A guide tooltip: for every hint that sends you somewhere ("add a key in Settings › API keys").
 * A white card with a gold top edge, the steps and a button that takes you there. Unlike the
 * short tip it can be clicked: it stays open while the pointer moves onto it (Floating UI's
 * safe triangle), opens on focus and on a tap, and Esc or a click outside closes it.
 * With no children it shows an ⓘ button; with children, they are what you point at.
 */
export function GuideTip({
  id,
  label,
  text,
  children,
  prefer = 'above',
}: {
  id: GuideId;
  /** The ⓘ button's name for screen readers. */
  label?: string | undefined;
  /**
   * This place's own short text, shown at the top of the card. One ⓘ holds both, so a title
   * never gets two ⓘ side by side.
   */
  text?: string | undefined;
  children?: ReactNode;
  prefer?: 'above' | 'below';
}) {
  const t = useTranslations('Guide');
  const [open, setOpen] = useState(false);
  // State, not a ref: Floating UI reads the arrow while it renders.
  const [arrowEl, setArrowEl] = useState<SVGSVGElement | null>(null);
  const cardId = useId();
  // Only one tip on the screen: opening the card closes any other tip, and another tip opening
  // closes the card. A click inside the card keeps it open (its buttons are made to be clicked).
  const close = useCallback(() => {
    setOpen(false);
  }, []);
  useOneTip(cardId, open, close, false);
  useEffect(() => {
    if (open) announceTip(cardId);
  }, [open, cardId]);
  const { refs, floatingStyles, context } = useFloating({
    open,
    onOpenChange: setOpen,
    placement: prefer === 'above' ? 'top' : 'bottom',
    strategy: 'fixed',
    whileElementsMounted: autoUpdate,
    middleware: [
      offset(10),
      flip({ padding: EDGE }),
      shift({ padding: EDGE }),
      arrow({ element: arrowEl, padding: 10 }),
    ],
  });
  const setReference = useCallback(
    (node: HTMLElement | null) => {
      refs.setReference(node);
    },
    [refs],
  );
  const setFloating = useCallback(
    (node: HTMLElement | null) => {
      refs.setFloating(node);
    },
    [refs],
  );
  const hover = useHover(context, { delay: { open: 80, close: 120 }, handleClose: safePolygon() });
  const focus = useFocus(context);
  const dismiss = useDismiss(context);
  const role = useRole(context, { role: 'dialog' });
  const { getReferenceProps, getFloatingProps } = useInteractions([hover, focus, dismiss, role]);
  const toggle = () => {
    setOpen((now) => !now);
  };

  return (
    <span className="relative inline-flex align-middle">
      {children ? (
        <span
          ref={setReference}
          className="inline-flex cursor-help"
          {...getReferenceProps({ onClick: toggle })}
        >
          {children}
        </span>
      ) : (
        <button
          ref={setReference}
          type="button"
          aria-label={label ?? t('more')}
          className="-m-1 inline-flex h-6 w-6 items-center justify-center rounded-full text-amber-600 hover:text-amber-700 focus-visible:outline-2 focus-visible:outline-brand-500"
          {...getReferenceProps({ onClick: toggle })}
        >
          <Icon icon={Info} />
        </button>
      )}
      {/* The card goes to the end of the page (a portal): it holds paragraphs and a list, which
          HTML does not allow inside a sentence's <p>, so it must never sit inside one. */}
      {open && (
        <FloatingPortal>
          <div
            ref={setFloating}
            id={cardId}
            style={floatingStyles}
            className="z-[75] w-[min(18rem,calc(100vw-1rem))] rounded-xl border border-slate-200 border-t-4 border-t-brand-400 bg-white p-3 text-left text-xs leading-relaxed font-normal text-slate-800 shadow-xl"
            {...getFloatingProps()}
          >
            <GuideBody
              id={id}
              intro={text}
              onGo={() => {
                setOpen(false);
              }}
            />
            <FloatingArrow
              ref={setArrowEl}
              context={context}
              fill={context.placement.startsWith('bottom') ? '#ffce00' : 'white'}
              stroke={context.placement.startsWith('bottom') ? '#ffce00' : '#e2e8f0'}
              strokeWidth={1}
              width={14}
              height={7}
            />
          </div>
        </FloatingPortal>
      )}
    </span>
  );
}

/**
 * An error, and when its fix is somewhere else in the app (a missing key, Gmail sending off),
 * the button that goes there and the "Get a key" link.
 */
export function ErrorGuide({ error, text }: { error: unknown; text: string }) {
  const guide = guideForError(getErrorCode(error)?.code);
  return (
    <span role="alert" className="block space-y-1.5 text-sm text-red-700">
      <span className="block">{text}</span>
      {guide && <GuideActions id={guide} />}
    </span>
  );
}
