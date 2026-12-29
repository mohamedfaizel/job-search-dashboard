import type { JobFilterOptions, JobsTableState, ListFilterKey } from '@jobsearch/data';
import { CalendarDays, Check, ChevronDown } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useCallback, useId, useRef, useState } from 'react';
import { Icon } from '../../../components/Icon';
import { useDismiss } from '../../../lib/use-dismiss';
import { capitalize } from '../format';
import { useJobFormat } from '../useJobFormat';
import { ColumnFilter } from './ColumnFilter';

/** The "Showing" choices, in days: the same steps as Posted in the search line. */
const POSTED_WITHIN = [1, 3, 7, 14, 30] as const;

interface Props {
  filters: JobsTableState['filters'];
  filterOptions: JobFilterOptions | undefined;
  postedWithinDays: number | null;
  minFit: number | null;
  onToggleFilter: (key: ListFilterKey, value: string) => void;
  onClearFilter: (key: ListFilterKey) => void;
  onPostedWithin: (days: number | null) => void;
  onMinFit: (minFit: number | null) => void;
}

/** The "Fit ≥ 70%" chip: a strong match, worth a closer look. */
const GOOD_FIT = 70;

/**
 * The filters you reach for most, as chips above the table: they work on phones too, where the
 * column headers are gone. They change the same filters as the column headers.
 */
export function QuickFilters({
  filters,
  filterOptions,
  postedWithinDays,
  minFit,
  onToggleFilter,
  onClearFilter,
  onPostedWithin,
  onMinFit,
}: Props) {
  const t = useTranslations('Jobs.quick');
  const f = useJobFormat();
  const goodFit = minFit === GOOD_FIT;
  const remote = filters.workplaces?.includes('REMOTE') ?? false;
  const chip = (on: boolean) =>
    `rounded-full border px-3 py-1 text-sm transition ${
      on
        ? 'border-brand-200 bg-brand-50 text-brand-700'
        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900'
    }`;

  return (
    <div role="group" aria-label={t('label')} className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        aria-pressed={goodFit}
        onClick={() => {
          onMinFit(goodFit ? null : GOOD_FIT);
        }}
        className={chip(goodFit)}
      >
        {t('goodFit', { fit: GOOD_FIT })}
      </button>
      <ColumnFilter
        chip
        column={t('country')}
        options={(filterOptions?.countryCodes ?? []).map((code) => ({
          value: code,
          label: f.country(code),
        }))}
        selected={filters.countryCodes ?? []}
        onToggle={(value) => {
          onToggleFilter('countryCodes', value);
        }}
        onClear={() => {
          onClearFilter('countryCodes');
        }}
      />
      <button
        type="button"
        aria-pressed={remote}
        onClick={() => {
          onToggleFilter('workplaces', 'REMOTE');
        }}
        className={chip(remote)}
      >
        {t('remote')}
      </button>
      <ColumnFilter
        chip
        column={t('seniority')}
        options={(filterOptions?.seniorities ?? []).map((v) => ({
          value: v,
          label: capitalize(v),
        }))}
        selected={filters.seniorities ?? []}
        onToggle={(value) => {
          onToggleFilter('seniorities', value);
        }}
        onClear={() => {
          onClearFilter('seniorities');
        }}
      />
      <select
        aria-label={t('posted')}
        value={postedWithinDays ?? ''}
        onChange={(e) => {
          onPostedWithin(e.target.value ? Number(e.target.value) : null);
        }}
        className={`${chip(postedWithinDays !== null)} appearance-none pr-3`}
      >
        <option value="">{`${t('posted')}: ${t('anyTime')}`}</option>
        {POSTED_WITHIN.map((days) => (
          <option key={days} value={days}>
            {`${t('posted')}: ${t(`within.d${days}`)}`}
          </option>
        ))}
      </select>
    </div>
  );
}

/**
 * "Showing: last 3 days ▾", first in the bar above the table. It looks like the All jobs switch
 * and opens a short list with a tick on the chosen time. Find jobs sets it to the search's Posted
 * days, so the table shows what the search looked for; "Any time" shows every job.
 */
export function PostedSelect({
  postedWithinDays,
  onPostedWithin,
}: {
  postedWithinDays: number | null;
  onPostedWithin: (days: number | null) => void;
}) {
  const t = useTranslations('Jobs.quick');
  const box = useRef<HTMLDivElement>(null);
  const listId = useId();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => {
    setOpen(false);
  }, []);
  useDismiss(open, box, close);
  const anyTime = { days: null as number | null, label: t('anyTime') };
  const choices = [
    anyTime,
    ...POSTED_WITHIN.map((days) => ({ days, label: t(`within.d${String(days)}`) })),
  ];
  // A time not in the list (a saved table from before) still reads right.
  const current = choices.find((c) => c.days === postedWithinDays) ?? anyTime;

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => {
          setOpen(!open);
        }}
        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[13px] whitespace-nowrap hover:border-brand-400 ${
          postedWithinDays === null
            ? 'border-slate-300 bg-white text-slate-700'
            : 'border-brand-400 bg-brand-50 font-medium text-slate-900'
        }`}
      >
        <Icon icon={CalendarDays} size="xs" className="text-slate-500" />
        {`${t('posted')}: ${current.label}`}
        <Icon icon={ChevronDown} size="xs" className={open ? 'rotate-180' : ''} />
      </button>
      {open && (
        <ul
          id={listId}
          aria-label={t('posted')}
          className="absolute top-full left-0 z-30 mt-1 w-52 rounded-lg border border-slate-200 bg-white p-1 shadow-lg"
        >
          {choices.map((choice) => {
            const picked = choice.days === postedWithinDays;
            return (
              <li key={choice.label}>
                <button
                  type="button"
                  aria-pressed={picked}
                  onClick={() => {
                    onPostedWithin(choice.days);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-slate-50 ${
                    picked ? 'font-semibold text-slate-900' : 'text-slate-700'
                  }`}
                >
                  <span className="w-4 text-emerald-700">
                    {picked && <Icon icon={Check} size="xs" />}
                  </span>
                  {choice.label}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
