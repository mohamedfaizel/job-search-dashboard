'use client';

import {
  arrow,
  autoUpdate,
  flip,
  FloatingArrow,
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
import { getErrorCode, GUIDES, guideForError, KEY_SIGNUP } from '@jobsearch/data';
import { ArrowRight, ExternalLink, Info } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { useCallback, useId, useState } from 'react';
import { EDGE } from './FloatTip';
import { Icon } from './Icon';

/** Each place in the app, as a web address. The phone has its own list. */
export const PLACE_HREF: Record<AppPlace, string> = {
  keys: '/settings?tab=keys',
  google: '/settings?tab=gmail',
  account: '/settings?tab=account',
  personal: '/profile?tab=personal',
  applications: '/profile?tab=applications',
  achievements: '/profile?tab=achievements',
  never: '/profile?tab=never',
  resume: '/resume?tab=files',
  jobMarket: '/jobs/add',
};

const GO =
  'inline-flex min-h-8 items-center gap-1 rounded-md bg-brand-400 px-2.5 py-1 text-xs font-semibold text-black hover:bg-brand-300 focus-visible:outline-2 focus-visible:outline-slate-900';
const GET =
  'inline-flex min-h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-slate-900';

/** The buttons of a guide: the place in the app, and the site that gives the key. */
export function GuideActions({ id, onGo }: { id: GuideId; onGo?: () => void }) {
  const t = useTranslations('Guide');
  const guide = GUIDES[id];
  const key = 'key' in guide ? guide.key : undefined;
  return (
    <div className="flex flex-wrap gap-1.5">
      <Link href={PLACE_HREF[guide.place]} onClick={() => onGo?.()} className={GO}>
        {t(`go.${guide.place}`)}
        <Icon icon={ArrowRight} size="xs" />
      </Link>
      {key && (
        <a href={KEY_SIGNUP[key]} target="_blank" rel="noopener noreferrer" className={GET}>
          {t(`get.${key}`)}
          <Icon icon={ExternalLink} size="xs" />
          <span className="sr-only"> {t('newTab')}</span>
        </a>
      )}
    </div>
  );
}

/** A guide has up to 3 numbered steps: Guide.<id>.s1, s2, s3. */
const STEPS = ['s1', 's2', 's3'] as const;

/** The card's inside: title, text, numbered steps and the buttons. */
function GuideBody({ id, onGo }: { id: GuideId; onGo: () => void }) {
  const t = useTranslations(`Guide.${id}`);
  const steps = STEPS.filter((step) => t.has(step)).map((step) => t(step));
  return (
    <>
      <p className="mb-1 text-[13px] font-semibold text-slate-900">{t('title')}</p>
      <p className="text-slate-700">{t('text')}</p>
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
  children,
  prefer = 'above',
}: {
  id: GuideId;
  /** The ⓘ button's name for screen readers. */
  label?: string;
  children?: ReactNode;
  prefer?: 'above' | 'below';
}) {
  const t = useTranslations('Guide');
  const [open, setOpen] = useState(false);
  // State, not a ref: Floating UI reads the arrow while it renders.
  const [arrowEl, setArrowEl] = useState<SVGSVGElement | null>(null);
  const cardId = useId();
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
      {open && (
        <div
          ref={setFloating}
          id={cardId}
          style={floatingStyles}
          className="z-[75] w-[min(18rem,calc(100vw-1rem))] rounded-xl border border-slate-200 border-t-4 border-t-brand-400 bg-white p-3 text-left text-xs leading-relaxed font-normal text-slate-800 shadow-xl"
          {...getFloatingProps()}
        >
          <GuideBody
            id={id}
            onGo={() => {
              setOpen(false);
            }}
          />
          <FloatingArrow
            ref={setArrowEl}
            context={context}
            fill="white"
            stroke="#e2e8f0"
            strokeWidth={1}
            width={14}
            height={7}
          />
        </div>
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
