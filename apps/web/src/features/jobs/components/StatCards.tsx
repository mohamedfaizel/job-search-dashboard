import type { Application } from '@jobsearch/data';
import { ChevronDown } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../../../components/Icon';
import { Tip } from '../../../components/Tip';

export type StatCardKey =
  | 'total'
  | 'SAVED'
  | 'APPLIED'
  | 'INTERVIEWING'
  | 'OFFER'
  | 'NO_REPLY'
  | 'REJECTED'
  | 'skipped'
  | 'hidden';

interface Props {
  /** Jobs matching the current search and filters, whatever their status. */
  total: number | undefined;
  applications: Application[] | undefined;
  hiddenCount: number | undefined;
  /** Jobs your skip rules held back (the Skipped filter). */
  skippedCount?: number | undefined;
  /** The card whose jobs the table shows now, if any. */
  active: StatCardKey | null;
  onSelect: (key: StatCardKey) => void;
  /** Jobs imported since your last visit, shown on the New chip (0 when there are none). */
  newCount?: number | undefined;
  /** True while the table shows only the New jobs. */
  newOnly?: boolean;
  onToggleNew?: (() => void) | undefined;
  /** Where the strip sits in its row (width, order). */
  className?: string;
}

/** The order of the switch. "new" is the New chip, a view of All jobs. */
const ORDER = [
  'total',
  'new',
  'SAVED',
  'APPLIED',
  'INTERVIEWING',
  'OFFER',
  'NO_REPLY',
  'REJECTED',
  'skipped',
  'hidden',
] as const;
type Item = (typeof ORDER)[number];

/** Always in the switch, even at 0. Hidden always waits under More (unless you are in it). */
const ALWAYS: readonly Item[] = ['total'];
const UNDER_MORE: readonly Item[] = ['hidden'];

/**
 * One small switch above the table: All jobs, then only the statuses that have jobs. The ones at
 * 0 and Hidden wait under "More ▾", so the line stays short. On a phone it scrolls sideways.
 */
export function StatCards({
  total,
  applications,
  hiddenCount,
  skippedCount,
  active,
  onSelect,
  newCount = 0,
  newOnly = false,
  onToggleNew,
  className = '',
}: Props) {
  const t = useTranslations('Jobs.cards');
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!moreOpen) return;
    // A click anywhere else, or Esc, closes the More list.
    const onDown = (event: MouseEvent) => {
      if (!moreRef.current?.contains(event.target as Node)) setMoreOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMoreOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [moreOpen]);

  const value = (key: Item): number | undefined => {
    if (key === 'total') return total;
    if (key === 'new') return newCount;
    if (key === 'hidden') return hiddenCount;
    if (key === 'skipped') return skippedCount;
    return applications?.filter((a) => a.status === key).length;
  };
  const pressed = (key: Item) => (key === 'new' ? newOnly : active === key);
  const items = ORDER.filter((key) => key !== 'new' || onToggleNew);
  const inSwitch = (key: Item) =>
    pressed(key) || ALWAYS.includes(key) || (!UNDER_MORE.includes(key) && (value(key) ?? 0) > 0);
  const shown = items.filter(inSwitch);
  const more = items.filter((key) => !inSwitch(key));

  const select = (key: Item) => {
    setMoreOpen(false);
    if (key === 'new') onToggleNew?.();
    else onSelect(key);
  };
  const label = (key: Item) => (
    <>
      {t(key)}
      <span className="font-semibold tabular-nums">{value(key) ?? '–'}</span>
    </>
  );

  return (
    <div className={`flex min-w-0 items-center gap-1.5 ${className}`}>
      <div
        role="group"
        aria-label={t('label')}
        // A phone wraps the choices onto two lines: nothing hides off the side.
        className="flex min-w-0 flex-wrap overflow-hidden rounded-lg border border-slate-300 bg-white sm:flex-nowrap sm:overflow-x-auto"
      >
        {shown.map((key, index) => (
          <Tip text={t(`${key}Hint`)} key={key}>
            <button
              type="button"
              aria-pressed={pressed(key)}
              onClick={() => {
                select(key);
              }}
              className={`flex shrink-0 items-center gap-1.5 px-2.5 py-1 text-[13px] whitespace-nowrap focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none focus-visible:ring-inset ${
                index > 0 ? 'border-l border-slate-200' : ''
              } ${
                pressed(key)
                  ? 'bg-slate-900 font-medium text-brand-400'
                  : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              {label(key)}
            </button>
          </Tip>
        ))}
      </div>
      {more.length > 0 && (
        <div ref={moreRef} className="relative shrink-0">
          <Tip text={t('moreHint')}>
            <button
              type="button"
              aria-expanded={moreOpen}
              aria-haspopup="menu"
              onClick={() => {
                setMoreOpen((open) => !open);
              }}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[13px] whitespace-nowrap text-slate-700 hover:bg-slate-50"
            >
              {t('more')} <Icon icon={ChevronDown} size="xs" inline />
            </button>
          </Tip>
          {moreOpen && (
            <div
              role="menu"
              aria-label={t('more')}
              className="absolute right-0 z-30 mt-1 min-w-44 rounded-lg border border-slate-200 bg-white py-1 shadow-lg"
            >
              {more.map((key) => (
                <Tip text={t(`${key}Hint`)} key={key}>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      select(key);
                    }}
                    className="flex w-full items-center justify-between gap-4 px-3 py-1.5 text-left text-[13px] text-slate-700 hover:bg-slate-50"
                  >
                    {label(key)}
                  </button>
                </Tip>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
