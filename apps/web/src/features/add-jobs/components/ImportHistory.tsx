import type { ImportSource, SyncRun } from '@jobsearch/data';
import { useContinueImport, useSyncRuns } from '@jobsearch/data';
import { ChevronDown } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { Icon } from '../../../components/Icon';
import { Tip } from '../../../components/Tip';
import { useErrorText } from '../../../i18n/useErrorText';
import { useDateTime } from '../format';

/** How many imports show before "Show more". */
const FIRST_ROWS = 8;

/**
 * On phones each import is a short card: the date, then the search, then the numbers on one
 * line, each with its column name (from data-label) in front. Wider screens get the normal table.
 */
const LINE = 'block px-3 sm:table-cell sm:py-1.5';
const COUNT =
  'inline-flex gap-1 pl-3 tabular-nums before:text-slate-600 before:content-[attr(data-label)] sm:table-cell sm:py-1.5 sm:pl-3 sm:pr-3 sm:text-right sm:before:content-none';

const SOURCE_TAG: Record<ImportSource, string> = {
  JOBHUNTER: 'bg-brand-50 text-amber-900 ring-brand-300',
  ARBEITSAGENTUR: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  COMPANY_BOARDS: 'bg-indigo-50 text-indigo-800 ring-indigo-200',
  JSEARCH: 'bg-slate-900 text-brand-300 ring-slate-900',
  ADZUNA: 'bg-sky-50 text-sky-800 ring-sky-200',
  ARBEITNOW: 'bg-rose-50 text-rose-800 ring-rose-200',
  THEJOBSAPI: 'bg-slate-900 text-brand-300 ring-slate-900',
};

/** Every import, newest first: what was searched and what it brought in, one line each. */
export function ImportHistory() {
  const errorText = useErrorText();
  const { data: runs, isPending, error } = useSyncRuns(20);
  const t = useTranslations('AddJobs.history');
  const [showAll, setShowAll] = useState(false);
  const shown = runs && !showAll ? runs.slice(0, FIRST_ROWS) : runs;
  const hidden = (runs?.length ?? 0) - FIRST_ROWS;

  return (
    <section aria-labelledby="history-heading" className="space-y-2">
      <h2 id="history-heading" className="text-base font-semibold text-slate-900">
        {t('heading')}
      </h2>
      {isPending && <p className="text-sm text-slate-600">{t('loading')}</p>}
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {t('loadError', { error: errorText(error) })}
        </p>
      )}
      {runs?.length === 0 && <p className="text-sm text-slate-600">{t('none')}</p>}
      {shown && shown.length > 0 && (
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <div>
            {/* table-fixed: the columns keep their size, so a long search wraps instead of widening the table. */}
            <table className="block w-full text-left text-sm sm:table sm:table-fixed">
              <caption className="sr-only">{t('caption')}</caption>
              <thead className="hidden bg-slate-50 text-[11px] tracking-wide text-slate-600 uppercase sm:table-header-group">
                <tr>
                  <th scope="col" className="w-44 px-3 py-2 font-semibold">
                    {t('when')}
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    {t('search')}
                  </th>
                  <th scope="col" className="w-16 px-3 py-2 text-right font-semibold">
                    {t('new')}
                  </th>
                  <th scope="col" className="w-20 px-3 py-2 text-right font-semibold">
                    {t('alreadySaved')}
                  </th>
                  <th scope="col" className="w-20 px-3 py-2 text-right font-semibold">
                    {t('credits')}
                  </th>
                  <th scope="col" className="w-28 px-3 py-2 font-semibold">
                    {t('pages')}
                  </th>
                </tr>
              </thead>
              <tbody className="block sm:table-row-group">
                {shown.map((run) => (
                  <RunRow key={run.id} run={run} />
                ))}
              </tbody>
            </table>
          </div>
          {hidden > 0 && (
            <div className="border-t border-slate-100 p-2 text-center">
              <button
                type="button"
                aria-expanded={showAll}
                onClick={() => {
                  setShowAll(!showAll);
                }}
                className="rounded-full border border-slate-300 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                {showAll ? t('showLess') : t('showMore', { count: hidden })}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

/** "greenhouse:n26" → "n26", for the short list under a run. */
const boardName = (board: string) => board.slice(board.indexOf(':') + 1);

function RunRow({ run }: { run: SyncRun }) {
  const t = useTranslations('AddJobs.history');
  const dateTime = useDateTime();
  const listId = useId();
  const [open, setOpen] = useState(false);

  return (
    <tr className="flex flex-wrap items-baseline gap-y-0.5 border-t border-slate-100 py-2 align-top text-slate-700 first:border-t-0 sm:table-row sm:py-0">
      <td
        className={`${LINE} basis-full text-xs whitespace-nowrap text-slate-600 sm:text-sm sm:text-slate-600`}
      >
        {dateTime(run.finishedAt)}
      </td>
      <td className={`${LINE} min-w-0 basis-full break-words`}>
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
          <span
            className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${SOURCE_TAG[run.source]}`}
          >
            {t(`sources.${run.source}`)}
          </span>
          {run.savedSearchName && (
            <span className="font-medium text-slate-900">{run.savedSearchName}:</span>
          )}
          {run.boards.length > 0 && (
            <button
              type="button"
              aria-expanded={open}
              aria-controls={listId}
              onClick={() => {
                setOpen(!open);
              }}
              className="inline-flex items-center gap-0.5 rounded-full border border-slate-300 bg-white px-2 py-0.5 text-xs font-medium text-slate-800 hover:border-slate-500 aria-expanded:border-slate-900"
            >
              {t('boards', { count: run.boards.length })}
              <Icon
                icon={ChevronDown}
                size="xs"
                className={`transition-transform ${open ? 'rotate-180' : ''}`}
              />
            </button>
          )}
          {run.summary && (
            <span
              data-tip={run.summary}
              className="line-clamp-2 min-w-0 basis-full break-words sm:basis-auto"
            >
              {run.summary}
            </span>
          )}
          {run.scheduled && (
            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-700">
              {t('scheduled')}
            </span>
          )}
        </div>
        {open && (
          <ul
            id={listId}
            className="mt-1.5 flex max-h-24 flex-wrap gap-1 overflow-y-auto rounded-md bg-slate-50 p-1.5"
          >
            {run.boards.map((board) => (
              <Tip text={board} key={board}>
                <li className="rounded bg-white px-1.5 py-0.5 text-[11px] text-slate-700 ring-1 ring-slate-200">
                  {boardName(board)}
                </li>
              </Tip>
            ))}
          </ul>
        )}
      </td>
      <td data-label={t('new')} className={COUNT}>
        {run.created}
      </td>
      <td data-label={t('alreadySaved')} className={COUNT}>
        {run.updated}
      </td>
      <td data-label={t('credits')} className={COUNT}>
        {run.creditsCharged ?? '–'}
      </td>
      <td className="pl-3 whitespace-nowrap sm:table-cell sm:px-3 sm:py-1.5">
        <MoreLeft run={run} />
      </td>
    </tr>
  );
}

/**
 * The "More left" cell: "Continue ›" when the import stopped with pages left (it fetches the
 * next pages of that same search), else a grey "Nothing left".
 */
function MoreLeft({ run }: { run: SyncRun }) {
  const errorText = useErrorText();
  const t = useTranslations('AddJobs.history');
  const continueImport = useContinueImport();
  const grey = 'text-xs text-slate-600';

  if (run.complete) {
    return (
      <Tip text={t('allFetchedTip')}>
        <span className={grey}>{t('allFetched')}</span>
      </Tip>
    );
  }
  if (!run.canContinue) {
    return (
      <Tip text={t('newerTip')}>
        <span className={grey}>{t('newer')}</span>
      </Tip>
    );
  }
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <Tip
        text={
          run.source === 'JOBHUNTER'
            ? t('continueCredits')
            : run.source === 'JSEARCH'
              ? t('continueJSearch')
              : t('continueTip')
        }
      >
        <button
          type="button"
          disabled={continueImport.isPending}
          onClick={() => {
            continueImport.mutate(run.id);
          }}
          className="rounded-md bg-slate-900 px-3 py-1 text-xs font-semibold whitespace-nowrap text-white hover:bg-black disabled:opacity-60"
        >
          {continueImport.isPending ? t('continuing') : t('continue')}
        </button>
      </Tip>
      {continueImport.isError && (
        <span role="alert" className="text-xs whitespace-normal text-red-700">
          {t('continueFailed', { error: errorText(continueImport.error) })}
        </span>
      )}
    </span>
  );
}
