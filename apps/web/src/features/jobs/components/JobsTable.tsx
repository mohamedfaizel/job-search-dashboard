import type {
  Job,
  JobFilterOptions,
  JobSortField,
  JobSortInput,
  JobsTableState,
  ListFilterKey,
} from '@jobsearch/data';
import { useTable } from '@tanstack/react-table';
import { useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { useIsPhone } from '../useIsPhone';
import { useJobFormat } from '../useJobFormat';
import { ColumnFilter } from './ColumnFilter';
import type { ColumnNameKey, RowActions } from './columns';
import { COLUMN_CONTROLS, columns, features, RowActionsContext } from './columns';
import { FitFilter, PostedFilter } from './HeaderFilters';
import { JobCards } from './JobCards';
import { SearchBox } from './SearchBox';
import { SortButton } from './SortButton';

export interface JobsTableProps extends RowActions {
  jobs: Job[];
  sort: JobSortInput | null;
  filters: JobsTableState['filters'];
  filterOptions: JobFilterOptions | undefined;
  onSort: (field: JobSortField) => void;
  onToggleFilter: (key: ListFilterKey, value: string) => void;
  onClearFilter: (key: ListFilterKey) => void;
  /** Dims the rows while a new page or sort is loading. */
  isFetching?: boolean;
  /** Columns switched off in the Columns menu, as { columnId: false }. */
  columnVisibility?: Record<string, boolean>;
  /** Ids of the ticked rows. */
  selected?: ReadonlySet<string>;
  onSelectionChange?: (selected: Set<string>) => void;
  /** The header's own controls: the search box (Job), Fit ≥ (Scores) and Posted within. */
  headerControls?: HeaderControls;
}

export interface HeaderControls {
  search: string;
  onSearch: (value: string) => void;
  minFit: number | null;
  onMinFit: (minFit: number | null) => void;
  postedWithinDays: number | null;
  onPostedWithin: (days: number | null) => void;
}

/**
 * The tick box and the Job column stay put while you scroll the table sideways, so you always
 * know which job a row is. The Job column's right edge gets a thin line to show where it ends.
 */
const STICKY: Record<string, string> = {
  select: 'sticky left-0 z-[1]',
  // z-[2] while hovered or focused, so a tooltip in the title cell sits over the next row.
  title:
    'sticky left-10 z-[1] min-w-52 hover:z-[2] focus-within:z-[2] shadow-[inset_-1px_0_0_var(--color-slate-200)]',
};

const NO_HIDDEN_COLUMNS: Record<string, boolean> = {};
const NO_SELECTION: ReadonlySet<string> = new Set();
const noop = () => undefined;

/**
 * The job posts table. It only displays what it is given and reports clicks; the
 * JobsDashboard container decides what data to fetch. That split makes it easy to
 * test and to show in Storybook.
 */
/**
 * A filter button's name starts with the column's own header, so voice control ("click Filter
 * Job") finds it: "Job (Company)", "Location (City · Country · Workplace)".
 */
function filterName(header: string, filters: string | null): string {
  return filters && filters !== header ? `${header} (${filters})` : header;
}

export function JobsTable({
  jobs,
  sort,
  filters,
  filterOptions,
  onSort,
  onToggleFilter,
  onClearFilter,
  openJob,
  setStatus,
  toggleHidden,
  showingHidden = false,
  newSince = null,
  queueNumbers,
  peopleCounts,
  openPeople,
  rowDelete,
  isFetching = false,
  columnVisibility = NO_HIDDEN_COLUMNS,
  selected = NO_SELECTION,
  onSelectionChange = noop,
  headerControls,
}: JobsTableProps) {
  const isPhone = useIsPhone();
  const f = useJobFormat();
  const t = useTranslations('Jobs.columns');
  const table = useTable({
    features,
    columns,
    data: jobs,
    getRowId: (job) => job.id,
    state: { columnVisibility },
  });
  const actions = useMemo(() => {
    const allSelected = jobs.length > 0 && jobs.every((job) => selected.has(job.id));
    return {
      openJob,
      setStatus,
      toggleHidden,
      showingHidden,
      newSince,
      queueNumbers,
      peopleCounts,
      openPeople,
      rowDelete,
      selected,
      allSelected,
      toggleSelected: (job: Job) => {
        const next = new Set(selected);
        if (!next.delete(job.id)) next.add(job.id);
        onSelectionChange(next);
      },
      toggleAll: () => {
        onSelectionChange(allSelected ? new Set() : new Set(jobs.map((job) => job.id)));
      },
    };
  }, [
    jobs,
    openJob,
    setStatus,
    toggleHidden,
    showingHidden,
    newSince,
    queueNumbers,
    peopleCounts,
    openPeople,
    rowDelete,
    selected,
    onSelectionChange,
  ]);

  // Phones get a list of cards: a wide table is hard to read on a narrow screen.
  if (isPhone) {
    return (
      <RowActionsContext.Provider value={actions}>
        <JobCards jobs={jobs} isFetching={isFetching} />
      </RowActionsContext.Provider>
    );
  }

  return (
    <RowActionsContext.Provider value={actions}>
      {/* Scrolls inside its own box so the header can stick to the top while you scroll. */}
      <div className="max-h-[70vh] overflow-auto rounded-xl border border-slate-200 bg-white">
        <table className="min-w-full text-left text-[13px]">
          <thead className="sticky top-0 z-10 bg-white/95 text-xs text-slate-600 shadow-[inset_0_-1px_0_var(--color-slate-200)] backdrop-blur">
            {table.getHeaderGroups().map((group) => (
              <tr key={group.id}>
                {group.headers.map((header) => {
                  const controls = COLUMN_CONTROLS[header.column.id] ?? {};
                  const direction =
                    controls.sortField && sort?.field === controls.sortField
                      ? sort.direction
                      : null;
                  const special = headerControls ? controls.special : undefined;
                  const columnName = special ? t(header.column.id as ColumnNameKey) : '';
                  // With the search box in its place, "Job" is only read out, not shown.
                  const label =
                    special === 'search' ? (
                      <span className="sr-only">{columnName}</span>
                    ) : (
                      <table.FlexRender header={header} />
                    );

                  return (
                    <th
                      key={header.id}
                      scope="col"
                      aria-sort={
                        direction === 'ASC'
                          ? 'ascending'
                          : direction === 'DESC'
                            ? 'descending'
                            : undefined
                      }
                      className={`px-2.5 py-3 font-medium whitespace-nowrap first:w-10 first:pl-4 ${
                        STICKY[header.column.id] ? `${STICKY[header.column.id]} z-20 bg-white` : ''
                      }`}
                    >
                      <div className="flex items-center gap-1">
                        {special === 'search' && headerControls && (
                          <SearchBox
                            search={headerControls.search}
                            onSearch={headerControls.onSearch}
                            className="mr-1 w-56"
                            inputClassName="h-8 text-xs"
                          />
                        )}
                        {controls.sortField ? (
                          <SortButton
                            direction={direction}
                            onClick={() => {
                              if (controls.sortField) onSort(controls.sortField);
                            }}
                          >
                            {label}
                          </SortButton>
                        ) : (
                          label
                        )}
                        {controls.filter && (
                          <ColumnFilter
                            column={filterName(
                              t(header.column.id as ColumnNameKey),
                              controls.filter.name ? t(controls.filter.name) : null,
                            )}
                            options={controls.filter.options(filterOptions, f)}
                            selected={filters[controls.filter.key] ?? []}
                            onToggle={(value) => {
                              if (controls.filter) onToggleFilter(controls.filter.key, value);
                            }}
                            onClear={() => {
                              if (controls.filter) onClearFilter(controls.filter.key);
                            }}
                          />
                        )}
                        {special === 'fit' && headerControls && (
                          <FitFilter
                            column={columnName}
                            minFit={headerControls.minFit}
                            onMinFit={headerControls.onMinFit}
                          />
                        )}
                        {special === 'posted' && headerControls && (
                          <PostedFilter
                            column={columnName}
                            postedWithinDays={headerControls.postedWithinDays}
                            onPostedWithin={headerControls.onPostedWithin}
                          />
                        )}
                        {controls.filters && (
                          <ColumnFilter
                            column={filterName(
                              t(header.column.id as ColumnNameKey),
                              controls.filters.map((c) => t(c.name)).join(' · '),
                            )}
                            groups={controls.filters.map((c) => ({
                              name: t(c.name),
                              options: c.options(filterOptions, f),
                              selected: filters[c.key] ?? [],
                              onToggle: (value) => {
                                onToggleFilter(c.key, value);
                              },
                            }))}
                            onClear={() => {
                              for (const c of controls.filters ?? []) onClearFilter(c.key);
                            }}
                          />
                        )}
                      </div>
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody className={isFetching ? 'opacity-60 transition-opacity' : undefined}>
            {table.getRowModel().rows.map((row) => (
              <tr key={row.id} className="group">
                {row.getVisibleCells().map((cell) => (
                  <td
                    key={cell.id}
                    className={`border-t border-slate-100 px-2.5 py-3 align-middle text-slate-700 transition-colors first:pl-4 ${
                      selected.has(row.id) ? 'bg-brand-50' : 'bg-white group-hover:bg-slate-50'
                    } ${STICKY[cell.column.id] ?? ''}`}
                  >
                    <table.FlexRender cell={cell} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </RowActionsContext.Provider>
  );
}
