import type { ApplicationStatus, Job, JobSortField, ListFilterKey } from '@jobsearch/data';
import {
  getErrorCode,
  clearAll,
  clearFilter,
  countActiveFilters,
  cycleSort,
  setPage,
  setPageSize,
  setFilterValues,
  setMinFit,
  setNewOnly,
  setQueueOnly,
  setNewSince,
  setPostedWithinDays,
  setSearch,
  setShowHidden,
  setShowSkipped,
  useAlertJobs,
  toggleFilterValue,
  toJobsPageArgs,
  useAppDispatch,
  useAppSelector,
  useApplyQueue,
  useChangeApplyQueue,
  useRecalculateFit,
  useJobFilterOptions,
  useHiddenJobCount,
  useJob,
  useJobPeopleCounts,
  useJobsPage,
  useJobsVisit,
  useMe,
  useMyApplications,
  useOutreachThread,
  usePeopleEnabled,
  useSetJobHidden,
  useUpdateJobStatus,
} from '@jobsearch/data';
import { RefreshCw, X } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ExportMenu } from '@/components/ExportMenu';
import { openQuickPanel } from '@/components/quickPanelEvents';
import { SetupBar } from '@/components/SetupRing';
import { WhatsNewCard } from '@/features/welcome/WhatsNewCard';
import { Icon } from '../../components/Icon';
import { Tip } from '../../components/Tip';
import { useErrorText } from '../../i18n/useErrorText';
import { DEFAULT_HIDDEN_COLUMNS, MENU_COLUMNS } from './components/columns';
import { ColumnsMenu } from './components/ColumnsMenu';
import type { TabRequest } from './components/JobDetailsDialog';
import { JobDetailsDialog } from './components/JobDetailsDialog';
import { JobsTable } from './components/JobsTable';
import { Pagination } from './components/Pagination';
import { LanguageSelect, PostedSelect, QuickFilters } from './components/QuickFilters';
import type { StatCardKey } from './components/StatCards';
import { StatCards } from './components/StatCards';
import { Toolbar } from './components/Toolbar';
import { WatchSuggestions } from './components/WatchSuggestions';
import { FindJobsBar } from './find/FindJobsBar';
import { useColumnVisibility } from './useColumnVisibility';
import { useIsPhone } from './useIsPhone';
import { DeleteJobsDialog, DeleteUndoBar, useJobDelete } from './useJobDelete';
import { usePendingApplies } from './usePendingApplies';
import { useSavedTableSettings } from './useSavedTableSettings';

/** How long the "Job hidden · Undo" bar stays before it goes away by itself. */
const UNDO_SHOW_MS = 8000;
const NO_JOBS: Job[] = [];
const STATUS_CARDS: StatCardKey[] = [
  'SAVED',
  'APPLIED',
  'INTERVIEWING',
  'OFFER',
  'NO_REPLY',
  'REJECTED',
];

const ERROR_BOX = 'rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800';

/** Connects the table to Redux (what the user chose) and TanStack Query (the data). */
export function JobsDashboard() {
  const errorText = useErrorText();
  const t = useTranslations('Jobs');
  const dispatch = useAppDispatch();
  const tableState = useAppSelector((state) => state.jobsTable);
  const args = useMemo(() => toJobsPageArgs(tableState), [tableState]);

  // Your saved filters and sort are put back first, so the table loads once, the way you left it.
  const settingsReady = useSavedTableSettings();
  const jobsQuery = useJobsPage(args, { enabled: settingsReady });
  const filterOptions = useJobFilterOptions();
  const updateStatus = useUpdateJobStatus();
  const setHidden = useSetJobHidden();
  const changeQueue = useChangeApplyQueue();
  const recalculateFit = useRecalculateFit();
  const hiddenCount = useHiddenJobCount();
  const applications = useMyApplications();
  const columnVisibility = useColumnVisibility(DEFAULT_HIDDEN_COLUMNS);
  const isPhone = useIsPhone();
  const [openJobId, setOpenJobId] = useState<string | null>(null);
  // The gold people count opens the job on its People tab.
  const [tabRequest, setTabRequest] = useState<TabRequest | null>(null);
  const peopleOn = usePeopleEnabled().data === true;
  const peopleCounts = useJobPeopleCounts(peopleOn).data;
  // A link like /jobs?job=<id> (from a notification) opens that job, then the URL is tidied.
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const linkedJob = searchParams.get('job');
  const [handledLink, setHandledLink] = useState<string | null>(null);
  if (linkedJob !== handledLink) {
    setHandledLink(linkedJob);
    if (linkedJob) {
      setOpenJobId(linkedJob);
      // /jobs?job=<id>&tab=people (from a person's "All jobs" view) opens the People tab;
      // &tab=apply (a job title in the Apply queue) opens its Apply kit.
      const linkedTab = searchParams.get('tab');
      if (linkedTab === 'people' || linkedTab === 'apply') {
        setTabRequest((last) => ({
          jobId: linkedJob,
          tab: linkedTab,
          n: (last?.n ?? 0) + 1,
        }));
      }
    }
  }
  // /jobs?thread=<id> (an Outreach bell note) opens that message's job on the People tab. A
  // message that is gone (deleted, or its person marked "do not contact") opens nothing.
  const linkedThreadParam = Number(searchParams.get('thread') ?? '');
  const [linkedThread, setLinkedThread] = useState<number | null>(null);
  if (
    Number.isInteger(linkedThreadParam) &&
    linkedThreadParam > 0 &&
    linkedThreadParam !== linkedThread
  ) {
    setLinkedThread(linkedThreadParam);
  }
  const threadJob = useOutreachThread(linkedThread).data;
  const [handledThread, setHandledThread] = useState<number | null>(null);
  if (threadJob && threadJob.id !== handledThread) {
    setHandledThread(threadJob.id);
    setOpenJobId(threadJob.jobId);
    setTabRequest((last) => ({
      jobId: threadJob.jobId,
      tab: 'people',
      n: (last?.n ?? 0) + 1,
      threadId: threadJob.id,
    }));
  }
  const hasLink = linkedJob !== null || searchParams.has('thread');
  useEffect(() => {
    if (hasLink) router.replace(pathname, { scroll: false });
  }, [hasLink, router, pathname]);
  // The last jobs hidden or brought back, for the "Undo" message.
  const [lastChange, setLastChange] = useState<{ jobs: Job[]; hidden: boolean } | null>(null);
  // The "Job hidden · Undo" bar goes away by itself after a while.
  useEffect(() => {
    if (!lastChange) return;
    const timer = setTimeout(() => {
      setLastChange(null);
    }, UNDO_SHOW_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [lastChange]);
  const [checked, setChecked] = useState<Set<string>>(() => new Set());
  const { data: user } = useMe();
  const applying = usePendingApplies(user?.id);
  // Its own request, so a job that is gone (deleted, or cleaned up after 30 days) just drops
  // the question instead of showing a red "not found" error.
  const confirmApplied = useUpdateJobStatus();
  const confirmFailed =
    confirmApplied.isError && getErrorCode(confirmApplied.error)?.code !== 'JOB_NOT_FOUND';
  const askingIds = useMemo(() => new Set(applying.pending.map((p) => p.id)), [applying.pending]);
  // Skipped is a kind of Hidden (a rule put it away), so it works the same: bring back, no Posted filter.
  const showingSkipped = tableState.showSkipped;
  const showingHidden = tableState.showHidden || showingSkipped;
  const skippedCount = useAlertJobs().data?.skipped;
  const columnChoices = useMemo(
    () => MENU_COLUMNS.map((column) => ({ ...column, label: t(`columns.${column.id}`) })),
    [t],
  );

  // "All jobs" counts your search and column filters, whatever the status card picked.
  const foundArgs = useMemo(() => {
    const filters = { ...tableState.filters };
    Reflect.deleteProperty(filters, 'applicationStatuses');
    return toJobsPageArgs({
      ...tableState,
      filters,
      // New and the queue are views of the list, not filters on the All jobs count.
      newOnly: false,
      queueOnly: false,
      showHidden: false,
      showSkipped: false,
      sort: null,
      page: 1,
      pageSize: 1,
    });
  }, [tableState]);
  const foundQuery = useJobsPage(foundArgs, { enabled: settingsReady });
  // A brand-new account: no jobs at all, nothing tracked or hidden, and no filter set.
  const nothingYet =
    !showingHidden &&
    countActiveFilters(tableState) === 0 &&
    !tableState.search.trim() &&
    foundQuery.data?.total === 0 &&
    hiddenCount.data === 0 &&
    applications.data?.length === 0;
  // No filter set, yet the list is empty: every job has moved to the Tracker.
  const allTracked =
    !showingHidden &&
    !tableState.newOnly &&
    !tableState.queueOnly &&
    countActiveFilters(tableState) === 0 &&
    !tableState.search.trim() &&
    foundQuery.data?.total === 0 &&
    (applications.data?.length ?? 0) > 0;

  const emptyText = () => {
    if (showingSkipped) return t('noSkipped');
    if (showingHidden) return t('noHidden');
    return allTracked ? t('allTracked') : t('noJobs');
  };

  // Opening Job posts starts a visit; jobs imported since the last one are New.
  const visit = useJobsVisit();
  const newSince = tableState.newSince;
  useEffect(() => {
    if (visit.isSuccess) dispatch(setNewSince(visit.data));
  }, [visit.isSuccess, visit.data, dispatch]);
  // How many New jobs there are in all (not hidden), whatever else is filtered.
  const newCountQuery = useJobsPage(
    { page: 1, pageSize: 1, filter: { createdAfter: newSince ?? '' } },
    { enabled: newSince !== null },
  );

  const pageJobs = jobsQuery.data?.items ?? NO_JOBS;
  // Each queued job's number, for the "Queue #2" badge in the table.
  const applyQueue = useApplyQueue();
  const queueNumbers = useMemo(
    () => new Map((applyQueue.data ?? []).map((item) => [item.jobId, item.number])),
    [applyQueue.data],
  );
  const jobDelete = useJobDelete({ queueNumbers, peopleCounts });
  // A delete waiting for its Undo time is already gone from the table.
  const jobs = useMemo(
    () => pageJobs.filter((job) => !jobDelete.waitingIds.has(job.id)),
    [pageJobs, jobDelete.waitingIds],
  );
  const { ask: askDelete, confirm: confirmDelete, cancelInline, inlineId } = jobDelete;
  const rowDelete = useMemo(
    () => ({
      ask: (job: Job) => {
        askDelete([job], { inline: true });
      },
      askingId: inlineId,
      confirm: (job: Job) => {
        confirmDelete([job], true);
      },
      cancel: cancelInline,
    }),
    [askDelete, confirmDelete, cancelInline, inlineId],
  );
  const openOnPage = jobs.find((job) => job.id === openJobId);
  // A job opened from the Apply queue may be on another page or filtered out: fetch it.
  const openFetched = useJob(openJobId, { enabled: openJobId !== null && !openOnPage });
  const openJob = openOnPage ?? (openFetched.data?.id === openJobId ? openFetched.data : null);
  // Only the ticked jobs still on screen count, so a new page or filter starts with none.
  const selectedJobs = useMemo(() => jobs.filter((job) => checked.has(job.id)), [jobs, checked]);
  const selected = useMemo(() => new Set(selectedJobs.map((job) => job.id)), [selectedJobs]);

  const handleSort = useCallback((field: JobSortField) => dispatch(cycleSort(field)), [dispatch]);
  const handleToggleFilter = useCallback(
    (key: ListFilterKey, value: string) => dispatch(toggleFilterValue({ key, value })),
    [dispatch],
  );
  const handleClearFilter = useCallback(
    (key: ListFilterKey) => dispatch(clearFilter(key)),
    [dispatch],
  );
  const handleSearch = useCallback((value: string) => dispatch(setSearch(value)), [dispatch]);
  const handleOpenJob = useCallback((job: Job) => {
    setOpenJobId(job.id);
  }, []);
  const handleOpenPeople = useCallback((job: Job) => {
    setOpenJobId(job.id);
    setTabRequest((last) => ({ jobId: job.id, tab: 'people', n: (last?.n ?? 0) + 1 }));
  }, []);
  const handleSetStatus = useCallback(
    (job: Job, status: ApplicationStatus) => {
      updateStatus.mutate({ id: job.id, status });
    },
    [updateStatus],
  );

  /** Hides the jobs (or brings them back, in Hidden jobs) and offers to undo it. */
  const changeHidden = useCallback(
    async (changed: Job[]) => {
      const hidden = !showingHidden;
      try {
        await Promise.all(changed.map((job) => setHidden.mutateAsync({ id: job.id, hidden })));
        setLastChange({ jobs: changed, hidden });
      } catch {
        // The error message under the toolbar says what went wrong.
      }
    },
    [setHidden, showingHidden],
  );
  const handleToggleHidden = useCallback(
    (job: Job) => {
      void changeHidden([job]);
    },
    [changeHidden],
  );
  // Which card matches what the table shows now: none when the Status column filter picks
  // something the cards don't cover, such as two statuses at once.
  const statuses = tableState.filters.applicationStatuses ?? [];
  const activeCard: StatCardKey | null = showingSkipped
    ? 'skipped'
    : showingHidden
      ? 'hidden'
      : statuses.length === 0
        ? tableState.newOnly || tableState.queueOnly
          ? null
          : 'total'
        : statuses.length === 1 && STATUS_CARDS.includes(statuses[0] as StatCardKey)
          ? (statuses[0] as StatCardKey)
          : null;

  /** Shows the card's jobs in the table. Clicking the card that is on goes back to all jobs. */
  const selectCard = (key: StatCardKey) => {
    const target = key === activeCard ? 'total' : key;
    setLastChange(null);
    // Picking a card leaves the New and queue views.
    dispatch(setNewOnly(false));
    dispatch(setQueueOnly(false));
    dispatch(setShowHidden(target === 'hidden'));
    dispatch(setShowSkipped(target === 'skipped'));
    const values =
      target === 'total' || target === 'hidden' || target === 'skipped' ? [] : [target];
    dispatch(setFilterValues({ key: 'applicationStatuses', values }));
  };

  const activeFilterCount = countActiveFilters(tableState);
  // Download / share: the jobs and the columns you see right now.
  const exportButton = (
    <ExportMenu
      filter={args.filter}
      sort={args.sort}
      columns={MENU_COLUMNS.map((column) => column.id).filter(
        (id) => columnVisibility.visibility[id] !== false,
      )}
    />
  );
  // Fit % updates by itself; this is only a "just in case" button.
  const recalculateButton = (
    <Tip text={t('recalculate.hint')}>
      <button
        type="button"
        onClick={() => {
          recalculateFit.mutate();
        }}
        disabled={recalculateFit.isPending}
        aria-label={recalculateFit.isPending ? t('recalculate.busy') : t('recalculate.button')}
        className={`flex shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-60 ${
          isPhone ? 'h-11 w-11 text-lg' : 'h-8 w-8 text-base'
        }`}
      >
        <span aria-hidden="true" className={recalculateFit.isPending ? 'animate-spin' : undefined}>
          <Icon icon={RefreshCw} />
        </span>
      </button>
    </Tip>
  );

  return (
    <section aria-labelledby="job-posts-heading" className="space-y-4">
      {/* The search line comes first, then one line over the table: the time it shows, the
          status chips and a few tools. The title is only for screen readers. */}
      {!showingHidden && <FindJobsBar />}
      {!showingHidden && <SetupBar />}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 id="job-posts-heading" className="sr-only">
          {showingSkipped ? t('skippedTitle') : showingHidden ? t('hiddenTitle') : t('title')}
        </h1>
        {!isPhone && !showingHidden && (
          <PostedSelect
            postedWithinDays={tableState.postedWithinDays}
            onPostedWithin={(days) => dispatch(setPostedWithinDays(days))}
          />
        )}
        {!showingHidden && (
          <LanguageSelect
            languages={tableState.filters.languages ?? []}
            available={filterOptions.data?.languages ?? []}
            onToggle={(code) => {
              handleToggleFilter('languages', code);
            }}
            onClear={() => {
              handleClearFilter('languages');
            }}
          />
        )}
        <StatCards
          className="order-last w-full md:order-none md:w-auto md:min-w-0 md:flex-1"
          total={foundQuery.data?.total}
          applications={applications.data}
          hiddenCount={hiddenCount.data}
          skippedCount={skippedCount}
          active={activeCard}
          onSelect={selectCard}
          newCount={newSince === null ? 0 : newCountQuery.data?.total}
          newOnly={tableState.newOnly}
          onToggleNew={showingHidden ? undefined : () => dispatch(setNewOnly(!tableState.newOnly))}
        />
        <div className="ml-auto flex items-center gap-2">
          {!isPhone && activeFilterCount > 0 && (
            <span className="flex items-center gap-2 text-sm whitespace-nowrap">
              <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-medium text-brand-700">
                {t('toolbar.active', { count: activeFilterCount })}
              </span>
              <button
                type="button"
                onClick={() => dispatch(clearAll())}
                className="text-brand-700 hover:underline"
              >
                {t('toolbar.clearAll')}
              </button>
            </span>
          )}
          {!isPhone && recalculateButton}
          {!isPhone && exportButton}
          {!isPhone && (
            <ColumnsMenu
              columns={columnChoices}
              visibility={columnVisibility.visibility}
              onToggle={columnVisibility.toggle}
              onShowAll={columnVisibility.showAll}
            />
          )}
        </div>
      </div>
      {showingSkipped && (
        <p className="text-sm text-slate-600">
          {t('skippedIntro')}{' '}
          <button
            type="button"
            onClick={() => {
              openQuickPanel('saved');
            }}
            className="font-medium text-slate-900 underline"
          >
            {t('skippedEdit')}
          </button>
        </p>
      )}
      {showingHidden && !showingSkipped && (
        <p className="text-sm text-slate-600">{t('hiddenIntro')}</p>
      )}
      {!showingHidden && <WhatsNewCard />}
      {!showingHidden && <WatchSuggestions />}

      <DeleteJobsDialog
        asking={jobDelete.asking}
        onConfirm={jobDelete.confirm}
        onCancel={jobDelete.cancelAsking}
      />
      <DeleteUndoBar
        jobs={jobDelete.waiting}
        onUndo={jobDelete.undo}
        onDismiss={jobDelete.sendWaiting}
      />
      {lastChange && (
        <p
          role="status"
          className="fixed inset-x-4 bottom-[calc(1rem+var(--tabbar))] z-30 mx-auto flex max-w-lg items-center gap-3 rounded-xl bg-slate-900 px-4 py-3 text-sm text-white shadow-lg"
        >
          <span className="min-w-0 flex-1">
            {lastChange.jobs.length === 1 && lastChange.jobs[0]
              ? t(lastChange.hidden ? 'undo.hidOne' : 'undo.backOne', {
                  title: lastChange.jobs[0].title,
                  company: lastChange.jobs[0].company.name,
                })
              : t(lastChange.hidden ? 'undo.hidMany' : 'undo.backMany', {
                  count: lastChange.jobs.length,
                })}
          </span>
          <button
            type="button"
            onClick={() => {
              const { jobs: changed, hidden } = lastChange;
              for (const job of changed) setHidden.mutate({ id: job.id, hidden: !hidden });
              setLastChange(null);
            }}
            className="font-semibold text-brand-300 hover:text-brand-200"
          >
            {t('undo.undo')}
          </button>
          <Tip text={t('undo.dismiss')}>
            <button
              type="button"
              aria-label={t('undo.dismiss')}
              onClick={() => {
                setLastChange(null);
              }}
              className="text-slate-400 hover:text-white"
            >
              <Icon icon={X} />
            </button>
          </Tip>
        </p>
      )}

      {applying.pending.length > 0 && (
        <ul
          aria-label={t('pending.label')}
          className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          {applying.pending.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-2">
              <span className="mr-auto">
                {t.rich('pending.question', {
                  title: p.title,
                  company: p.company,
                  b: (chunks) => <span className="font-medium">{chunks}</span>,
                })}
              </span>
              <button
                type="button"
                onClick={() => {
                  applying.answer(p.id);
                  confirmApplied.mutate({ id: p.id, status: 'APPLIED' });
                }}
                className="rounded-md bg-brand-600 px-3 py-1 font-medium text-white hover:bg-brand-700"
              >
                {t('pending.yes')}
              </button>
              <button
                type="button"
                onClick={() => {
                  applying.answer(p.id);
                }}
                className="rounded-md px-3 py-1 text-emerald-800 hover:bg-emerald-100"
              >
                {t('pending.notYet')}
              </button>
            </li>
          ))}
        </ul>
      )}

      {/* On a computer the search box and the filters sit in the table's header. */}
      {isPhone && (
        <Toolbar
          search={tableState.search}
          onSearch={handleSearch}
          activeFilterCount={activeFilterCount}
          onClearAll={() => dispatch(clearAll())}
          quickFilters={
            <QuickFilters
              filters={tableState.filters}
              filterOptions={filterOptions.data}
              postedWithinDays={tableState.postedWithinDays}
              minFit={tableState.minFit}
              onToggleFilter={handleToggleFilter}
              onClearFilter={handleClearFilter}
              onPostedWithin={(days) => dispatch(setPostedWithinDays(days))}
              onMinFit={(minFit) => dispatch(setMinFit(minFit))}
            />
          }
        >
          {recalculateButton}
          {exportButton}
        </Toolbar>
      )}

      {selectedJobs.length > 0 && (
        <div
          role="region"
          aria-label={t('selection.label')}
          className="flex flex-wrap items-center gap-2 rounded-xl border border-brand-200 bg-brand-50 px-4 py-2 text-sm text-brand-900"
        >
          <span className="mr-auto font-medium">
            {t('selection.count', { count: selectedJobs.length })}
          </span>
          {!showingHidden && (
            <button
              type="button"
              onClick={() => {
                for (const job of selectedJobs) {
                  if (job.applicationStatus === 'NONE') handleSetStatus(job, 'SAVED');
                }
                setChecked(new Set());
              }}
              className="rounded-md bg-white px-3 py-1 font-medium text-brand-700 ring-1 ring-brand-200 hover:bg-brand-100"
            >
              {t('selection.save')}
            </button>
          )}
          {!showingHidden && (
            <button
              type="button"
              onClick={() => {
                changeQueue.mutate({ jobIds: selectedJobs.map((job) => job.id) });
                setChecked(new Set());
              }}
              className="rounded-md bg-white px-3 py-1 font-medium text-brand-700 ring-1 ring-brand-200 hover:bg-brand-100"
            >
              {t('selection.addToQueue')}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              void changeHidden(selectedJobs);
              setChecked(new Set());
            }}
            className="rounded-md bg-white px-3 py-1 font-medium text-brand-700 ring-1 ring-brand-200 hover:bg-brand-100"
          >
            {showingHidden ? t('selection.unhide') : t('selection.hide')}
          </button>
          <Tip text={t('selection.deleteHint')}>
            <button
              type="button"
              onClick={() => {
                jobDelete.ask(selectedJobs);
                setChecked(new Set());
              }}
              className="rounded-md bg-white px-3 py-1 font-medium text-red-700 ring-1 ring-red-200 hover:bg-red-50"
            >
              {t('selection.delete')}
            </button>
          </Tip>
          <button
            type="button"
            onClick={() => {
              setChecked(new Set());
            }}
            className="px-2 py-1 text-brand-700 hover:underline"
          >
            {t('selection.clear')}
          </button>
        </div>
      )}

      {jobsQuery.isError && (
        <div role="alert" className={ERROR_BOX}>
          {t('errors.load', { error: errorText(jobsQuery.error) })}
        </div>
      )}
      {jobDelete.error && (
        <div role="alert" className={ERROR_BOX}>
          {t('errors.delete', { error: jobDelete.error })}
        </div>
      )}
      {setHidden.isError && (
        <div role="alert" className={ERROR_BOX}>
          {t('errors.hide', { error: errorText(setHidden.error) })}
        </div>
      )}
      {changeQueue.isError && (
        <div role="alert" className={ERROR_BOX}>
          {t('errors.queue', { error: errorText(changeQueue.error) })}
        </div>
      )}
      {updateStatus.isError && (
        <div role="alert" className={ERROR_BOX}>
          {t('errors.status', { error: errorText(updateStatus.error) })}
        </div>
      )}
      {confirmFailed && (
        <div role="alert" className={ERROR_BOX}>
          {t('errors.status', { error: errorText(confirmApplied.error) })}
        </div>
      )}

      <JobsTable
        jobs={jobs}
        sort={tableState.sort}
        filters={tableState.filters}
        filterOptions={filterOptions.data}
        onSort={handleSort}
        onToggleFilter={handleToggleFilter}
        onClearFilter={handleClearFilter}
        openJob={handleOpenJob}
        setStatus={handleSetStatus}
        toggleHidden={handleToggleHidden}
        showingHidden={showingHidden}
        newSince={newSince}
        queueNumbers={queueNumbers}
        peopleCounts={peopleCounts}
        openPeople={handleOpenPeople}
        rowDelete={rowDelete}
        isFetching={jobsQuery.isFetching && !jobsQuery.isPending}
        columnVisibility={columnVisibility.visibility}
        selected={selected}
        onSelectionChange={setChecked}
        headerControls={{
          search: tableState.search,
          onSearch: handleSearch,
          minFit: tableState.minFit,
          onMinFit: (minFit) => dispatch(setMinFit(minFit)),
          postedWithinDays: tableState.postedWithinDays,
          onPostedWithin: (days) => dispatch(setPostedWithinDays(days)),
        }}
      />

      {jobsQuery.isPending && <p className="text-center text-sm text-slate-600">{t('loading')}</p>}
      {jobsQuery.isSuccess && jobs.length === 0 && nothingYet && (
        <div className="space-y-3 rounded-lg border border-dashed border-slate-300 p-8 text-center">
          <p className="text-base font-semibold text-slate-900">{t('empty.title')}</p>
          <p className="text-sm text-slate-600">{t('empty.text')}</p>
        </div>
      )}
      {jobsQuery.isSuccess && jobs.length === 0 && !nothingYet && (
        <p className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-sm text-slate-600">
          {emptyText()}
        </p>
      )}

      {jobsQuery.data && (
        // No extra room under the page buttons: the Apply queue lives in the header's Quick
        // panel now, so nothing floats over "Next".
        <div data-testid="pager">
          <Pagination
            page={tableState.page}
            pageSize={tableState.pageSize}
            total={jobsQuery.data.total}
            onPageChange={(page) => dispatch(setPage(page))}
            onPageSizeChange={(size) => dispatch(setPageSize(size))}
          />
        </div>
      )}

      <JobDetailsDialog
        job={openJob}
        onOpen={(job) => {
          setOpenJobId(job.id);
        }}
        onClose={() => {
          setOpenJobId(null);
        }}
        onStatusChange={(status) => {
          if (openJob) handleSetStatus(openJob, status);
        }}
        onToggleHidden={handleToggleHidden}
        onDelete={(job) => {
          setOpenJobId(null);
          jobDelete.ask([job]);
        }}
        showingHidden={showingHidden}
        asking={askingIds}
        onApplyStarted={applying.start}
        onApplyAnswered={(job) => {
          applying.answer(job.id);
        }}
        tabRequest={tabRequest}
      />
    </section>
  );
}
