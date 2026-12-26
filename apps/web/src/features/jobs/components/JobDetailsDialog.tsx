import type { ApplicationStatus, Job } from '@jobsearch/data';
import {
  useApplyQueue,
  useChangeApplyQueue,
  useJobAd,
  useJobInsights,
  useJobPeopleCounts,
  useLastPdfCheck,
  useAiScoreEnabled,
  usePeopleEnabled,
} from '@jobsearch/data';
import { Check, ChevronUp, Ellipsis, Lock, Maximize2, Minimize2, Minus, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon, OpensElsewhere } from '../../../components/Icon';
import { Tip } from '../../../components/Tip';
import { useAiState } from '../../../lib/ai-status';
import { useDismiss } from '../../../lib/use-dismiss';
import { capitalize } from '../format';
import { MessageDrafts } from '../messages/MessageDrafts';
import { HunterGuide } from '../people/HunterGuide';
import { PeoplePanel } from '../people/PeoplePanel';
import { useIsPhone } from '../useIsPhone';
import { useJobFormat } from '../useJobFormat';
import { AiOffNote, AiStateTag, AiTag } from './AiLabels';
import { ApplyKitPanel, useApplyStep } from './ApplyKitPanel';
import { BookmarkIcon, EyeIcon, EyeSlashIcon, TrashIcon } from './icons';
import { InsightsPanel } from './InsightsPanel';
import { JobAdPanel } from './JobAdPanel';
import { JobStories } from './JobStories';
import { JobTrust } from './JobTrust';
import { MatchPanel, scoreTone } from './MatchPanel';
import { PopupLayoutContext } from './popupLayout';
import { StatusSelect } from './StatusSelect';
import { GoneMark, StillOpen } from './StillOpen';
import { TailorPanel } from './TailorPanel';
import { useTabLocks } from './useTabLocks';

interface Props {
  job: Job | null;
  onClose: () => void;
  /** Opens a minimized job again (makes it the open job). */
  onOpen: (job: Job) => void;
  onStatusChange: (status: ApplicationStatus) => void;
  /** Hides the job (or brings it back, in Hidden jobs). No Hide button without it. */
  onToggleHidden?: ((job: Job) => void) | undefined;
  /** The bin: asks before it deletes the job for good. */
  onDelete?: ((job: Job) => void) | undefined;
  /** The popup was opened from Hidden jobs, so the button brings the job back. */
  showingHidden?: boolean;
  /** Jobs whose posting you opened from the Apply kit, waiting for "Did you apply?". */
  asking?: ReadonlySet<string>;
  onApplyStarted?: (job: Job) => void;
  onApplyAnswered?: (job: Job) => void;
  /** Opens this job on one tab (the gold people count on My Jobs opens People). */
  tabRequest?: TabRequest | null;
}

/** "Open job X on tab Y". `n` changes with every click, so the same request works twice. */
export interface TabRequest {
  jobId: string;
  tab: Tab;
  n: number;
  /** People tab: a saved message to open at once (from a bell note). */
  threadId?: number;
}

const NOBODY: ReadonlySet<string> = new Set();
const noop = () => undefined;

const ALL_TABS = ['fit', 'apply', 'people', 'ad', 'match'] as const;
export type Tab = (typeof ALL_TABS)[number];

const ICON_BUTTON =
  'h-11 w-11 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 sm:h-9 sm:w-9';
const BUTTON =
  'inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50';
/** 44 px icon buttons in the phone footer. */
const PHONE_ICON =
  'h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700';
/** The popup's main button: one row with the icons on a phone, its own size on a computer. */
const PRIMARY =
  'inline-flex h-11 min-w-0 flex-1 items-center justify-center rounded-lg bg-brand-600 px-4 text-sm font-semibold text-white hover:bg-brand-700 sm:h-9 sm:flex-none';
const FIT_PILL = {
  green: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  orange: 'bg-amber-50 text-amber-700 ring-amber-200',
  red: 'bg-red-50 text-red-700 ring-red-200',
} as const;

/** "Applied" and every later step mean you already sent it. */
const SENT: ReadonlySet<ApplicationStatus> = new Set([
  'APPLIED',
  'INTERVIEWING',
  'OFFER',
  'REJECTED',
  'NO_REPLY',
]);

/**
 * Company · place · posted · seniority · workplace · visa · salary · German, on one line.
 * On a phone the header shows only `short` (company · city · seniority · workplace, one line),
 * and the Job ad tab shows the `rest` (posted, visa, salary, German).
 */
function MetaLine({ job, part = 'all' }: { job: Job; part?: 'all' | 'short' | 'rest' }) {
  const insights = useJobInsights(job.id);
  const f = useJobFormat();
  const t = useTranslations('Jobs.popup');
  const salary = f.salary(job.salaryMinUsd, job.salaryMaxUsd);
  const level = insights.data ? f.germanLevel(insights.data) : '';
  const place = [job.city, job.countryCode].filter(Boolean).join(', ');
  const posted = t('posted', { date: f.date(job.postedAt) });
  const seniority = job.seniority && capitalize(job.seniority);
  const workplace = job.workplace && f.workplace(job.workplace);
  const rest: ReactNode[] = [
    job.visa === 'OFFERS' && f.visa('OFFERS'),
    salary && (job.salaryEstimated ? t('estimated', { salary }) : salary),
    insights.data?.germanRequired && (
      <Tip text={insights.data.germanLevelEstimated ? f.estimatedLevelHint : undefined}>
        <span className="font-medium text-amber-700">
          {level ? t('germanLevelRequired', { level }) : t('germanRequired')}
        </span>
      </Tip>
    ),
  ];
  const byPart: Record<typeof part, ReactNode[]> = {
    all: [job.company.name, place, posted, seniority, workplace, ...rest],
    short: [job.company.name, job.city ?? place, seniority, workplace],
    rest: [posted, ...rest],
  };
  const parts = byPart[part].filter(Boolean);
  return (
    <p className={`text-sm text-slate-600 ${part === 'short' ? 'truncate' : ''}`}>
      {parts.map((item, i) => (
        <span key={i}>
          {i > 0 && ' · '}
          {item}
        </span>
      ))}
    </p>
  );
}

/** Everything inside the popup for one job. Keyed by job, so it opens on the Fit tab. */
function JobDetails({
  job,
  onClose,
  onStatusChange,
  onToggleHidden,
  onDelete,
  showingHidden,
  maximized,
  onToggleMaximized,
  onMinimize,
  asking,
  onApplyStarted,
  onApplyAnswered,
  tabRequest,
}: Omit<
  Required<Props>,
  'job' | 'asking' | 'onToggleHidden' | 'onDelete' | 'onOpen' | 'tabRequest'
> & {
  job: Job;
  asking: boolean;
  onToggleHidden: Props['onToggleHidden'];
  onDelete: Props['onDelete'];
  maximized: boolean;
  onToggleMaximized: () => void;
  onMinimize: () => void;
  tabRequest: TabRequest | null;
}) {
  const t = useTranslations('Jobs.popup');
  // The tab you picked, and the newest "open on tab" request you had seen then. A newer
  // request for this job (the gold people count) wins until you pick a tab again.
  const requestN = tabRequest?.jobId === job.id ? tabRequest.n : 0;
  const [choice, setChoice] = useState<{ tab: Tab; n: number }>({ tab: 'fit', n: 0 });
  const peopleOn = usePeopleEnabled().data === true;
  // An admin can switch the AI score off (Admin › Limits) for everyone.
  const aiScoreOn = useAiScoreEnabled().data !== false;
  // Tabs never hide for a missing resume or key: a small gold lock says what is missing.
  const tabs: readonly Tab[] = ALL_TABS.filter((id) => id !== 'match' || aiScoreOn);
  const locks = useTabLocks(peopleOn);
  const wanted = tabRequest && requestN > choice.n ? tabRequest.tab : choice.tab;
  // A tab that is hidden now (the AI score was switched off) falls back to Fit.
  const tab = tabs.includes(wanted) ? wanted : 'fit';
  const setTab = (next: Tab) => {
    setChoice({ tab: next, n: requestN });
  };
  const applySteps = useApplyStep(job.id);
  const tabRefs = useRef<Partial<Record<Tab, HTMLButtonElement | null>>>({});
  const saved = job.applicationStatus !== 'NONE';
  const sent = SENT.has(job.applicationStatus);
  const queue = useApplyQueue();
  const changeQueue = useChangeApplyQueue();
  const queued = queue.data?.some((item) => item.jobId === job.id) ?? false;
  // A failed PDF check shows on the Apply tab too, so you see it from any tab.
  const pdfCheck = useLastPdfCheck(job.id);
  const pdfProblem = pdfCheck?.items.some((item) => !item.ok) ?? false;
  // On a phone the footer is one row: Hide, Save and More (status, queue, posting) as icons,
  // next to the main button, so the tabs get most of the screen.
  const isPhone = useIsPhone();
  const [moreOpen, setMoreOpen] = useState(false);
  const footer = useRef<HTMLElement>(null);
  const closeMore = () => {
    setMoreOpen(false);
  };
  useDismiss(moreOpen, footer, closeMore);
  const peopleCount = useJobPeopleCounts(peopleOn).data?.get(job.id) ?? 0;
  const extras = !isPhone || moreOpen;
  // Table rows come without the ad text, so the popup loads it.
  const ad = useJobAd(job.id, job.description);
  const layout = useMemo(
    () => ({ wide: maximized, adText: ad.description ?? '' }),
    [maximized, ad.description],
  );

  // Arrow keys move between tabs, as screen reader users expect from a tab list.
  const onTabKey = (e: KeyboardEvent) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const index = tabs.indexOf(tab);
    const next = tabs[(index + step + tabs.length) % tabs.length] ?? 'fit';
    setTab(next);
    tabRefs.current[next]?.focus();
  };

  return (
    <div className={`flex flex-col ${maximized ? 'h-full' : 'h-dvh sm:h-[85vh] sm:max-h-[760px]'}`}>
      <header className="flex flex-col gap-2 border-b border-slate-200 px-4 pt-3 sm:px-5 sm:pt-4">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1 space-y-1 pt-1.5 sm:pt-1">
            <div className="flex items-center gap-x-2.5 gap-y-1 sm:flex-wrap">
              <h2
                id={`job-dialog-title-${job.id}`}
                className="max-w-full min-w-0 truncate text-base font-semibold text-slate-900 sm:max-w-none sm:text-lg sm:whitespace-normal"
              >
                {job.title}
              </h2>
              <GoneMark job={job} />
              {job.fitScore !== null && job.fitEstimate && (
                <Tip text={t('fitGuessHint')}>
                  <span className="inline-flex h-6 shrink-0 items-center rounded-full border border-dashed border-slate-400 px-2 text-xs font-medium whitespace-nowrap text-slate-600">
                    {t('fitGuessPill', { score: job.fitScore })}
                  </span>
                </Tip>
              )}
              {job.fitScore !== null && !job.fitEstimate && (
                <Tip text={t('fitPillHint')}>
                  <span
                    className={`inline-flex h-6 shrink-0 items-center rounded-full px-2 text-xs font-medium whitespace-nowrap ring-1 ring-inset ${FIT_PILL[scoreTone(job.fitScore) as keyof typeof FIT_PILL]}`}
                  >
                    {t('fitPill', { score: job.fitScore })}
                  </span>
                </Tip>
              )}
            </div>
            <MetaLine job={job} part={isPhone ? 'short' : 'all'} />
            {/* Opening the Apply tab checks again, so you don't apply to a closed ad. Both checks
                are small chips in one row, so the tabs get the screen; details are in the tips. */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <StillOpen job={job} autoCheck={tab === 'apply'} />
              <JobTrust job={job} />
            </div>
          </div>
          <div className="flex shrink-0 items-center">
            <Tip text={sent ? t('onTracker') : saved ? t('removeFromTracker') : t('saveLabel')}>
              <button
                type="button"
                onClick={() => {
                  onStatusChange(saved ? 'NONE' : 'SAVED');
                }}
                disabled={sent}
                aria-pressed={saved}
                aria-label={t('saveLabel')}
                className={`${ICON_BUTTON} hidden disabled:opacity-60 sm:inline-flex ${saved ? 'text-brand-600' : ''}`}
              >
                <BookmarkIcon filled={saved} className="h-[18px] w-[18px]" />
              </button>
            </Tip>
            {onToggleHidden && (
              <Tip text={showingHidden ? t('bringBack') : t('hideHint')}>
                <button
                  type="button"
                  onClick={() => {
                    onToggleHidden(job);
                  }}
                  aria-label={showingHidden ? t('bringBackLabel') : t('hideLabel')}
                  className={`${ICON_BUTTON} hidden sm:inline-flex`}
                >
                  {showingHidden ? (
                    <EyeIcon className="h-[18px] w-[18px]" />
                  ) : (
                    <EyeSlashIcon className="h-[18px] w-[18px]" />
                  )}
                </button>
              </Tip>
            )}
            {onDelete && (
              <Tip text={t('deleteHint')}>
                <button
                  type="button"
                  onClick={() => {
                    onDelete(job);
                  }}
                  aria-label={t('deleteLabel')}
                  className={`${ICON_BUTTON} hidden hover:text-red-600 sm:inline-flex`}
                >
                  <TrashIcon className="h-[18px] w-[18px]" />
                </button>
              </Tip>
            )}
            <span aria-hidden="true" className="mx-1 hidden h-5 w-px bg-slate-200 sm:block" />
            <Tip text={t('minimizeHint')}>
              <button
                type="button"
                onClick={onMinimize}
                aria-label={t('minimize')}
                className={`${ICON_BUTTON} inline-flex`}
              >
                <Icon icon={Minus} />
              </button>
            </Tip>
            <Tip text={maximized ? t('restore') : t('maximize')}>
              <button
                type="button"
                onClick={onToggleMaximized}
                aria-label={maximized ? t('restore') : t('maximize')}
                className={`${ICON_BUTTON} hidden sm:inline-flex`}
              >
                <Icon icon={maximized ? Minimize2 : Maximize2} />
              </button>
            </Tip>
            <Tip text={t('close')}>
              <button
                type="button"
                onClick={onClose}
                aria-label={t('close')}
                className={`${ICON_BUTTON} inline-flex`}
              >
                <Icon icon={X} />
              </button>
            </Tip>
          </div>
        </div>

        <div
          role="tablist"
          aria-label={t('tabsLabel')}
          className="-mx-4 flex gap-4 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:gap-6 sm:px-0"
        >
          {tabs.map((id) => (
            <Tip
              text={
                // A locked tab's tip says why it is locked: one tip per tab, not one on the
                // tab and another on its lock.
                locks[id]
                  ? t(`locks.${locks[id]}`)
                  : id === 'fit'
                    ? t('fitTabHint')
                    : id === 'match'
                      ? t('matchTabHint')
                      : undefined
              }
              key={id}
            >
              <button
                ref={(el) => {
                  tabRefs.current[id] = el;
                }}
                type="button"
                role="tab"
                id={`job-tab-${id}`}
                aria-selected={tab === id}
                aria-controls={`job-panel-${id}`}
                tabIndex={tab === id ? 0 : -1}
                onKeyDown={onTabKey}
                onClick={() => {
                  setTab(id);
                }}
                className={`-mb-px h-11 shrink-0 border-b-2 px-0.5 text-sm font-medium whitespace-nowrap ${
                  tab === id
                    ? 'border-brand-600 text-brand-700'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                {t(`tabs.${id}`)}
                {locks[id] && (
                  <span className="ml-1 align-middle">
                    <Icon icon={Lock} size="xs" className="text-amber-600" />
                    <span className="sr-only"> {t(`locks.${locks[id]}`)}</span>
                  </span>
                )}
                {id === 'apply' && (
                  <span className="ml-1 align-middle max-sm:hidden">
                    <AiTag kind="chat" />
                  </span>
                )}
                {id === 'match' && (
                  <span className="ml-1 align-middle max-sm:hidden">
                    <AiStateTag />
                  </span>
                )}
                {id === 'people' && peopleCount > 0 && (
                  <Tip text={t('peopleCount', { count: peopleCount })}>
                    <span className="ml-1 rounded-full bg-amber-300 px-1.5 text-[11px] font-bold text-slate-900">
                      {peopleCount}
                    </span>
                  </Tip>
                )}
                {id === 'apply' && pdfProblem && (
                  <span
                    data-tip={t('pdfProblem')}
                    className="ml-1 rounded-full bg-amber-100 px-1.5 text-[11px] font-bold text-amber-800"
                  >
                    !<span className="sr-only"> {t('pdfProblem')}</span>
                  </span>
                )}
              </button>
            </Tip>
          ))}
        </div>
      </header>

      <PopupLayoutContext.Provider value={layout}>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {/* Every tab stays mounted, so a half-done Apply step survives a look at the ad. */}
          <TabPanel id="fit" active={tab}>
            <InsightsPanel jobId={job.id} />
          </TabPanel>
          <TabPanel id="apply" active={tab}>
            <JobStories jobId={job.id} />
            <ApplyKitPanel
              steps={applySteps}
              job={job}
              onStatusChange={onStatusChange}
              asking={asking}
              onApplyStarted={onApplyStarted}
              onAnswered={onApplyAnswered}
            />
          </TabPanel>
          {/* People: who to contact (when People is on for you), then messages to copy. */}
          <TabPanel id="people" active={tab}>
            <div className="space-y-6">
              <JobStories jobId={job.id} />
              {locks.people && <HunterGuide />}
              {peopleOn && (
                <PeoplePanel
                  jobId={job.id}
                  active={tab === 'people'}
                  openThread={
                    tabRequest?.jobId === job.id && tabRequest.threadId !== undefined
                      ? { threadId: tabRequest.threadId, n: tabRequest.n }
                      : null
                  }
                />
              )}
              <MessageDrafts job={job} active={tab === 'people'} />
            </div>
          </TabPanel>
          <TabPanel id="ad" active={tab}>
            {isPhone && (
              <div className="mb-3">
                <MetaLine job={job} part="rest" />
              </div>
            )}
            <JobAdPanel
              jobId={job.id}
              description={ad.description}
              loading={ad.loading}
              adLanguage={job.language}
            />
          </TabPanel>
          {aiScoreOn && (
            <TabPanel id="match" active={tab}>
              <AiMatch jobId={job.id} hasDescription={ad.loading || Boolean(ad.description)} />
            </TabPanel>
          )}
        </div>
      </PopupLayoutContext.Provider>

      <footer
        ref={footer}
        className="flex flex-wrap items-center gap-2 border-t border-slate-200 px-3 py-2.5 sm:px-5 sm:py-3"
      >
        {extras && (
          <span className="flex items-center gap-2 text-sm text-slate-600 max-sm:w-full">
            <span aria-hidden="true">{t('status')}</span>
            <StatusSelect
              label={t('statusLabel')}
              value={job.applicationStatus}
              onChange={onStatusChange}
            />
          </span>
        )}
        <span className="hidden flex-1 sm:block" />
        {extras && tab === 'apply' && !sent && (
          <Tip text={queued ? t('removeQueue') : t('addQueueHint')}>
            <button
              type="button"
              disabled={changeQueue.isPending}
              aria-pressed={queued}
              onClick={() => {
                changeQueue.mutate({ jobIds: [job.id], remove: queued });
              }}
              className={`${BUTTON} disabled:opacity-50 ${queued ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100' : ''}`}
            >
              {queued && <Icon icon={Check} inline />}
              {queued ? t('inQueue') : t('addQueue')}
            </button>
          </Tip>
        )}
        {isPhone && moreOpen && onDelete && (
          <Tip text={t('deleteHint')}>
            <button
              type="button"
              onClick={() => {
                onDelete(job);
              }}
              className={`${BUTTON} text-red-700`}
            >
              <TrashIcon className="h-4 w-4" />
              {t('delete')}
            </button>
          </Tip>
        )}
        {extras && job.url && (
          <a
            href={job.url}
            target="_blank"
            rel="noreferrer"
            onClick={() => {
              // You may apply there, so the dashboard asks "Did you apply?" later.
              if (!SENT.has(job.applicationStatus)) onApplyStarted(job);
            }}
            className={BUTTON}
          >
            {t('openPosting')}
            <OpensElsewhere />
          </a>
        )}
        {isPhone && (
          <>
            {onToggleHidden && (
              <Tip text={showingHidden ? t('bringBackLabel') : t('hideLabel')}>
                <button
                  type="button"
                  onClick={() => {
                    onToggleHidden(job);
                  }}
                  aria-label={showingHidden ? t('bringBackLabel') : t('hideLabel')}
                  className={`${PHONE_ICON} inline-flex`}
                >
                  {showingHidden ? (
                    <EyeIcon className="h-5 w-5" />
                  ) : (
                    <EyeSlashIcon className="h-5 w-5" />
                  )}
                </button>
              </Tip>
            )}
            <Tip text={t('saveLabel')}>
              <button
                type="button"
                onClick={() => {
                  onStatusChange(saved ? 'NONE' : 'SAVED');
                }}
                disabled={sent}
                aria-pressed={saved}
                aria-label={t('saveLabel')}
                className={`${PHONE_ICON} inline-flex disabled:opacity-60 ${saved ? 'text-brand-600' : ''}`}
              >
                <BookmarkIcon filled={saved} className="h-5 w-5" />
              </button>
            </Tip>
            <Tip text={t('moreActions')}>
              <button
                type="button"
                aria-expanded={moreOpen}
                aria-label={t('moreActions')}
                onClick={() => {
                  setMoreOpen((was) => !was);
                }}
                className={`${PHONE_ICON} inline-flex`}
              >
                <Icon icon={Ellipsis} size="md" />
              </button>
            </Tip>
          </>
        )}
        {tab !== 'apply' ? (
          <button
            type="button"
            onClick={() => {
              setTab('apply');
            }}
            className={PRIMARY}
          >
            {t('apply')}
          </button>
        ) : (
          !sent && (
            <button
              type="button"
              onClick={() => {
                onStatusChange('APPLIED');
                onApplyAnswered(job);
              }}
              className={PRIMARY}
            >
              <Icon icon={Check} inline />
              {t('markApplied')}
            </button>
          )
        )}
      </footer>
    </div>
  );
}

function TabPanel({ id, active, children }: { id: Tab; active: Tab; children: ReactNode }) {
  return (
    <div
      role="tabpanel"
      id={`job-panel-${id}`}
      aria-labelledby={`job-tab-${id}`}
      hidden={id !== active}
      className="px-4 py-4 sm:px-5 sm:py-5"
    >
      {children}
    </div>
  );
}

/** The AI score tab: Resume-Matcher's score and tailoring, with what they read and cost. */
function AiMatch({ jobId, hasDescription }: { jobId: string; hasDescription: boolean }) {
  const t = useTranslations('Jobs.popup');
  const aiState = useAiState();
  return (
    <div className="space-y-4">
      <AiOffNote state={aiState} />
      <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm leading-relaxed text-slate-700">
        {t.rich('aiIntro', { b: (chunks) => <strong>{chunks}</strong> })}
      </p>
      {hasDescription ? (
        <div className="overflow-hidden rounded-xl border border-slate-200">
          <MatchPanel jobId={jobId} />
          <TailorPanel jobId={jobId} />
        </div>
      ) : (
        <p className="text-sm text-slate-600">{t('noDescription')}</p>
      )}
    </div>
  );
}

/** How many jobs can wait as small bars at the bottom, like chats on LinkedIn. */
export const MAX_DOCKED = 5;

/**
 * The job popup. Uses the native <dialog> element, which gives focus trapping,
 * Escape-to-close and a backdrop for free.
 *
 * Minimize turns the popup into a small bar at the bottom right, and the page works again. Up
 * to five jobs can wait there side by side; a sixth pushes out the oldest. Each job keeps its
 * own popup mounted, so a half-done Apply step is still there when you open it again.
 */
export function JobDetailsDialog({
  job,
  onClose,
  onOpen,
  onStatusChange,
  onToggleHidden,
  onDelete,
  showingHidden = false,
  asking = NOBODY,
  onApplyStarted = noop,
  onApplyAnswered = noop,
  tabRequest = null,
}: Props) {
  // Stays as you left it for the next job you open.
  const [maximized, setMaximized] = useState(false);
  // Every job with a popup (open or minimized), in the order they came. The order never
  // changes, because moving an open <dialog> in the page closes it.
  const [windows, setWindows] = useState<Job[]>([]);
  // The minimized ones, oldest first.
  const [docked, setDocked] = useState<string[]>([]);

  if (job) {
    const known = windows.find((w) => w.id === job.id);
    if (known !== job) {
      setWindows(known ? windows.map((w) => (w.id === job.id ? job : w)) : [...windows, job]);
    }
    // Opened again (from its bar or the table): no longer a bar.
    if (docked.includes(job.id)) setDocked(docked.filter((id) => id !== job.id));
  }

  const forget = (ids: string[]) => {
    setWindows((list) => list.filter((w) => !ids.includes(w.id)));
    setDocked((list) => list.filter((id) => !ids.includes(id)));
  };
  const minimize = (id: string) => {
    const next = [...docked.filter((d) => d !== id), id];
    const pushedOut = next.slice(0, Math.max(0, next.length - MAX_DOCKED));
    setDocked(next.slice(pushedOut.length));
    if (pushedOut.length) setWindows((list) => list.filter((w) => !pushedOut.includes(w.id)));
    onClose();
  };

  return (
    <>
      {windows.map((w) => {
        const isOpen = w.id === job?.id;
        const slot = docked.indexOf(w.id);
        if (!isOpen && slot < 0) return null;
        const shown = isOpen ? job : w;
        return (
          <JobWindow
            key={w.id}
            job={shown}
            // Newest bar on the right, older ones to its left.
            slot={isOpen ? null : docked.length - 1 - slot}
            maximized={maximized}
            onToggleMaximized={() => {
              setMaximized((m) => !m);
            }}
            onMinimize={() => {
              minimize(w.id);
            }}
            onOpen={() => {
              onOpen(w);
            }}
            onClose={() => {
              forget([w.id]);
              if (isOpen) onClose();
            }}
            onStatusChange={onStatusChange}
            onToggleHidden={onToggleHidden}
            onDelete={onDelete}
            showingHidden={showingHidden}
            asking={asking.has(w.id)}
            onApplyStarted={onApplyStarted}
            onApplyAnswered={onApplyAnswered}
            tabRequest={tabRequest}
          />
        );
      })}
    </>
  );
}

/** One job's popup: full size, or a small bar at the bottom when `slot` is set. */
function JobWindow({
  job,
  slot,
  maximized,
  onToggleMaximized,
  onMinimize,
  onOpen,
  onClose,
  onStatusChange,
  onToggleHidden,
  onDelete,
  showingHidden,
  asking,
  onApplyStarted,
  onApplyAnswered,
  tabRequest,
}: {
  job: Job;
  slot: number | null;
  maximized: boolean;
  onToggleMaximized: () => void;
  onMinimize: () => void;
  onOpen: () => void;
  onClose: () => void;
  onStatusChange: Props['onStatusChange'];
  onToggleHidden: Props['onToggleHidden'];
  onDelete: Props['onDelete'];
  showingHidden: boolean;
  asking: boolean;
  onApplyStarted: (job: Job) => void;
  onApplyAnswered: (job: Job) => void;
  tabRequest: TabRequest | null;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const minimized = slot !== null;
  const modal = useRef(false);
  // Swapping between modal and the small bar closes the dialog for a moment: not a real close.
  const swapping = useRef(false);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const wantModal = !minimized;
    if (dialog.open && modal.current === wantModal) return;
    if (dialog.open) {
      swapping.current = true;
      dialog.close();
    }
    if (wantModal) dialog.showModal();
    else dialog.show();
    modal.current = wantModal;
  }, [minimized]);

  const titleId = `job-dock-title-${job.id}`;
  return (
    <dialog
      ref={ref}
      onClose={() => {
        if (swapping.current) {
          swapping.current = false;
          return;
        }
        onClose();
      }}
      aria-labelledby={minimized ? titleId : `job-dialog-title-${job.id}`}
      style={minimized ? ({ '--slot': slot } as CSSProperties) : undefined}
      className={
        minimized
          ? // Side by side on wide screens, stacked on small ones.
            'fixed top-auto right-4 bottom-[calc(1.25rem+var(--slot)*3.5rem+var(--tabbar))] left-auto z-50 m-0 w-[min(14rem,calc(100vw-2rem))] rounded-lg p-0 shadow-xl ring-1 ring-slate-200 lg:right-[calc(5.5rem+var(--slot)*14.5rem)] lg:bottom-5'
          : `p-0 shadow-2xl backdrop:bg-slate-900/40 backdrop:backdrop-blur-sm max-sm:m-0 max-sm:h-dvh max-sm:max-h-none max-sm:w-screen max-sm:max-w-none max-sm:rounded-none ${
              maximized
                ? 'm-0 h-dvh max-h-none w-screen max-w-none rounded-none'
                : 'm-auto w-full max-w-3xl rounded-2xl'
            }`
      }
    >
      {minimized && <JobDock job={job} titleId={titleId} onOpen={onOpen} onClose={onClose} />}
      <div hidden={minimized} className={maximized && !minimized ? 'h-full' : undefined}>
        <JobDetails
          job={job}
          onClose={onClose}
          onStatusChange={onStatusChange}
          onToggleHidden={onToggleHidden}
          onDelete={onDelete}
          showingHidden={showingHidden}
          maximized={maximized}
          onToggleMaximized={onToggleMaximized}
          onMinimize={onMinimize}
          asking={asking}
          onApplyStarted={onApplyStarted}
          onApplyAnswered={onApplyAnswered}
          tabRequest={tabRequest}
        />
      </div>
    </dialog>
  );
}

/** The minimized popup: a small bar with the job's title, to open it again or close it. */
function JobDock({
  job,
  titleId,
  onOpen,
  onClose,
}: {
  job: Job;
  titleId: string;
  onOpen: () => void;
  onClose: () => void;
}) {
  const t = useTranslations('Jobs.popup');
  const ICON =
    'inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 hover:text-slate-900';
  return (
    <div className="flex items-center gap-0.5 bg-white py-1 pr-1 pl-2.5">
      <Tip text={`${job.title} · ${job.company.name}`}>
        <button
          type="button"
          onClick={onOpen}
          className="flex min-w-0 flex-1 flex-col text-left leading-tight"
        >
          <span id={titleId} className="truncate text-sm font-medium text-slate-900">
            {job.title}
          </span>
          <span className="truncate text-xs text-slate-600">{job.company.name}</span>
        </button>
      </Tip>
      <Tip text={t('openAgain')}>
        <button type="button" onClick={onOpen} aria-label={t('openAgain')} className={ICON}>
          <Icon icon={ChevronUp} size="xs" />
        </button>
      </Tip>
      <Tip text={t('close')}>
        <button type="button" onClick={onClose} aria-label={t('close')} className={ICON}>
          <Icon icon={X} size="xs" />
        </button>
      </Tip>
    </div>
  );
}
