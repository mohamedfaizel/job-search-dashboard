import { ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';
import { useCallback, useId, useRef, useState } from 'react';
import { Icon } from '../../../components/Icon';
import { useDismiss } from '../../../lib/use-dismiss';

export interface PickOption {
  value: string;
  label: string;
  /** A small grey title above this line, starting a group ("Regions", "Countries"). */
  heading?: string;
}

interface Props {
  /** The button's name for screen readers, such as "Country". */
  label: string;
  /** What the closed button shows: "Germany · Berlin", "2 countries". */
  summary: string;
  options: readonly PickOption[];
  picked: readonly string[];
  onToggle: (value: string) => void;
  /** A box at the top of the list to filter it, with this placeholder. */
  search?: { placeholder: string; value: string; onChange: (value: string) => void };
  /** Shown under the list, like the City box under the countries. */
  footer?: ReactNode;
  className?: string;
}

/**
 * A button that opens a short list with a tick box on each line, to pick several at once
 * (countries, job types). A click outside or Esc closes it.
 */
export function MultiPick({
  label,
  summary,
  options,
  picked,
  onToggle,
  search,
  footer,
  className = '',
}: Props) {
  const listId = useId();
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => {
    setOpen(false);
  }, []);
  useDismiss(open, box, close);

  return (
    <div ref={box} className={`relative ${className}`}>
      <button
        type="button"
        aria-label={`${label}: ${summary}`}
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => {
          setOpen(!open);
        }}
        className="flex h-9 w-full items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 text-left text-sm text-slate-900 shadow-sm hover:border-brand-400 focus-visible:outline-2 focus-visible:outline-brand-400"
      >
        <span className="min-w-0 flex-1 truncate">{summary}</span>
        <Icon
          icon={ChevronDown}
          size="xs"
          className={`shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>
      {open && (
        <div
          id={listId}
          role="group"
          aria-label={label}
          className="absolute top-full left-0 z-30 mt-1 w-64 rounded-lg border border-slate-200 bg-white p-2 shadow-lg"
        >
          {search && (
            <input
              type="search"
              aria-label={search.placeholder}
              placeholder={search.placeholder}
              value={search.value}
              onChange={(event) => {
                search.onChange(event.target.value);
              }}
              className="mb-1.5 h-8 w-full rounded-md border border-slate-300 px-2 text-sm"
            />
          )}
          <ul className="max-h-60 overflow-y-auto">
            {options.map((option) => (
              <li key={option.value}>
                {option.heading && (
                  <p className="px-1.5 pt-1.5 pb-0.5 text-[11px] font-semibold text-slate-500">
                    {option.heading}
                  </p>
                )}
                <label className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-sm text-slate-800 hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={picked.includes(option.value)}
                    onChange={() => {
                      onToggle(option.value);
                    }}
                    className="size-4 rounded border-slate-300 accent-slate-900"
                  />
                  {option.label}
                </label>
              </li>
            ))}
          </ul>
          {footer && <div className="mt-1.5 border-t border-slate-100 pt-2">{footer}</div>}
        </div>
      )}
    </div>
  );
}
