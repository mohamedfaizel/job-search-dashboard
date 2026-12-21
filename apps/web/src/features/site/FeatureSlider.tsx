'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { KeyboardEvent } from 'react';
import { useEffect, useId, useRef, useState } from 'react';
import { Icon } from '../../components/Icon';
import { Tip } from '../../components/Tip';
import { Tag, TickList } from './SiteChrome';

const SLIDES = [
  { key: 'find', img: '/site/job-market.jpg', w: 1100, h: 548 },
  { key: 'apply', img: '/site/apply.jpg', w: 1100, h: 773 },
  { key: 'autopilot', img: '/site/autopilot-kits.jpg', w: 704, h: 820 },
  { key: 'resume', img: '/site/resume-designs.jpg', w: 1400, h: 247 },
  { key: 'tracker', img: '/site/tracker.jpg', w: 1100, h: 773 },
] as const;

/** How long each slide shows before the next one. */
export const SLIDE_MS = 6000;

const ARROW =
  'flex h-9 w-9 items-center justify-center rounded-full bg-black text-brand-400 hover:bg-neutral-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black';

/**
 * "What it does" on About us: the five main parts of the app as tabs over one slide (two short
 * lines and a picture). It moves on by itself every 6 s, waits while the pointer is on it, and
 * stops for good once you pick a tab or an arrow. It never moves for people who asked for less
 * motion. ← and → move between tabs.
 */
export function FeatureSlider() {
  const t = useTranslations('Site.slider');
  const id = useId();
  const [at, setAt] = useState(0);
  const [auto, setAuto] = useState(true);
  const [hover, setHover] = useState(false);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    const still =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!auto || hover || still) return;
    const timer = window.setInterval(() => {
      setAt((i) => (i + 1) % SLIDES.length);
    }, SLIDE_MS);
    return () => {
      window.clearInterval(timer);
    };
  }, [auto, hover]);

  const pick = (index: number, focus = false) => {
    const next = (index + SLIDES.length) % SLIDES.length;
    setAuto(false);
    setAt(next);
    if (focus) tabs.current[next]?.focus();
  };
  const onKey = (event: KeyboardEvent) => {
    const step: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1 };
    const by = step[event.key];
    if (by === undefined) return;
    event.preventDefault();
    pick(at + by, true);
  };

  const slide = SLIDES[at] ?? SLIDES[0];
  return (
    // Pointing at the slider only pauses it; nothing here needs the mouse to work.
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div
      className="overflow-hidden rounded-2xl border border-slate-200 bg-white"
      onMouseEnter={() => {
        setHover(true);
      }}
      onMouseLeave={() => {
        setHover(false);
      }}
    >
      <div
        role="tablist"
        aria-label={t('label')}
        className="flex flex-wrap gap-2 border-b border-slate-200 bg-slate-50 p-3"
      >
        {SLIDES.map(({ key }, i) => (
          <button
            key={key}
            ref={(element) => {
              tabs.current[i] = element;
            }}
            type="button"
            role="tab"
            id={`${id}-tab-${String(i)}`}
            aria-selected={i === at}
            aria-controls={`${id}-panel`}
            tabIndex={i === at ? 0 : -1}
            onClick={() => {
              pick(i);
            }}
            onKeyDown={onKey}
            className="group flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-sm font-bold hover:border-slate-400 aria-selected:border-black aria-selected:bg-black aria-selected:text-white"
          >
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-200 text-[11px] font-black group-aria-selected:bg-brand-400 group-aria-selected:text-black">
              {i + 1}
            </span>
            {t(`${key}Tab`)}
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        id={`${id}-panel`}
        aria-labelledby={`${id}-tab-${String(at)}`}
        className="grid items-center gap-6 p-5 md:min-h-[24rem] md:grid-cols-12 md:gap-8 md:p-8"
      >
        <div className="md:col-span-5">
          <Tag>{t(`${slide.key}Tag`)}</Tag>
          <h3 className="mt-3 text-2xl font-bold tracking-tight">{t(`${slide.key}Title`)}</h3>
          <TickList items={[t(`${slide.key}1`), t(`${slide.key}2`)]} />
        </div>
        <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-slate-100 p-2 md:col-span-7 md:h-80">
          <img
            key={slide.img}
            src={slide.img}
            alt={t(`${slide.key}Alt`)}
            width={slide.w}
            height={slide.h}
            className="max-h-full max-w-full rounded-lg object-contain"
          />
        </div>
      </div>
      <div className="flex items-center justify-between border-t border-slate-200 px-4 py-2.5">
        <Tip text={t('previous')}>
          <button
            type="button"
            onClick={() => {
              pick(at - 1);
            }}
            className={ARROW}
          >
            <Icon icon={ChevronLeft} />
          </button>
        </Tip>
        <div aria-hidden="true" className="flex gap-2">
          {SLIDES.map(({ key }, i) => (
            <span
              key={key}
              className={`h-2 rounded-full ${i === at ? 'w-6 bg-black' : 'w-2 bg-slate-300'}`}
            />
          ))}
        </div>
        <Tip text={t('next')}>
          <button
            type="button"
            onClick={() => {
              pick(at + 1);
            }}
            className={ARROW}
          >
            <Icon icon={ChevronRight} />
          </button>
        </Tip>
      </div>
    </div>
  );
}
