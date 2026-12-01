import type { ApiKeyKind, ImportSource } from '@jobsearch/data';
import { useMyApiKeys, useMyPoolKey } from '@jobsearch/data';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { useEffect, useId, useRef, useState } from 'react';
import { InfoTip } from '../../../components/InfoTip';
import { AdzunaKey, JobHunterKeys, JSearchKey } from '../../settings/components/ApiKeys';
import { GROUP_LABEL } from './Field';

/** The sources as they are listed: those that need no key first. */
const NO_KEY: readonly ImportSource[] = ['ARBEITSAGENTUR', 'COMPANY_BOARDS', 'ARBEITNOW'];
const WITH_KEY: readonly ImportSource[] = ['JOBHUNTER', 'JSEARCH', 'ADZUNA'];

/** The key each keyed source reads. */
const KEY_OF: Partial<Record<ImportSource, ApiKeyKind>> = {
  JOBHUNTER: 'JOBHUNTER',
  JSEARCH: 'JSEARCH',
  ADZUNA: 'ADZUNA',
};

/**
 * Whether a source can run for you: `free` needs no key, `mine` uses your saved key, `shared`
 * uses a key lent from the Key pool (JobsPipe only), `off` has no key yet.
 */
export type SourceStatus = 'free' | 'mine' | 'shared' | 'off';

/** Each source's status. `ready` is false until your keys have loaded (all count as usable). */
export function useSourceStatus() {
  const keys = useMyApiKeys();
  const pool = useMyPoolKey();
  const ready = keys.isSuccess && !pool.isPending;
  const status = (source: ImportSource): SourceStatus => {
    const kind = KEY_OF[source];
    if (!kind) return 'free';
    if (!keys.isSuccess || keys.data.some((key) => key.kind === kind)) return 'mine';
    if (source === 'JOBHUNTER' && pool.data?.state === 'APPROVED') return 'shared';
    return 'off';
  };
  return { ready, status, keys: keys.data ?? [] };
}

interface Props {
  value: ImportSource[];
  onChange: (sources: ImportSource[]) => void;
  error?: string | undefined;
}

/**
 * "Where to look": every source as a checkbox card, in three groups: no key needed, with your
 * key, and greyed out until you add a key. "Add key" opens the same key box as Settings right
 * here, and a saved key turns its source on and ticks it.
 */
export function SourcePicker({ value, onChange, error }: Props) {
  const t = useTranslations('AddJobs.sync');
  const { status, keys } = useSourceStatus();
  // The source whose "Add key" was clicked last. Once its key is saved its box closes, its card
  // moves up with a "key saved" tag, and it is ticked (once, so you can untick it again).
  const [adding, setAdding] = useState<ImportSource | null>(null);
  const addingStatus = adding ? status(adding) : null;
  const ticked = useRef<ImportSource | null>(null);
  useEffect(() => {
    if (!adding || addingStatus === 'off' || ticked.current === adding) return;
    ticked.current = adding;
    if (!value.includes(adding)) onChange([...value, adding]);
  }, [adding, addingStatus, value, onChange]);

  const mine = WITH_KEY.filter((source) => status(source) !== 'off');
  const off = WITH_KEY.filter((source) => status(source) === 'off');
  const saved = (kind: ApiKeyKind) => keys.find((key) => key.kind === kind) ?? null;

  const group = (name: 'noKey' | 'withKey' | 'needsKey', sources: readonly ImportSource[]) =>
    sources.length > 0 && (
      <SourceGroup
        name={t(`groups.${name}.name`)}
        tip={t(`groups.${name}.tip`)}
        sources={sources}
        value={value}
        status={status}
        added={adding && addingStatus !== 'off' ? adding : null}
        onToggle={(source) => {
          onChange(value.includes(source) ? value.filter((v) => v !== source) : [...value, source]);
        }}
        onAddKey={(source) => {
          ticked.current = null;
          setAdding(source);
        }}
      >
        {adding && sources.includes(adding) && addingStatus === 'off' && (
          <div className="col-span-full space-y-2 rounded-md border border-slate-900 bg-white p-3">
            {adding === 'JOBHUNTER' && <JobHunterKeys saved={saved('JOBHUNTER')} nested />}
            {adding === 'JSEARCH' && <JSearchKey saved={saved('JSEARCH')} nested />}
            {adding === 'ADZUNA' && <AdzunaKey saved={saved('ADZUNA')} nested />}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-600">{t('addKey.note')}</p>
              <button
                type="button"
                onClick={() => {
                  setAdding(null);
                }}
                className="rounded-md border border-slate-300 px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-50"
              >
                {t('addKey.close')}
              </button>
            </div>
          </div>
        )}
      </SourceGroup>
    );

  return (
    <div className="space-y-2">
      {group('noKey', NO_KEY)}
      {group('withKey', mine)}
      {group('needsKey', off)}
      {error && (
        <p id="sync-sources-error" role="alert" className="text-xs text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

interface GroupProps {
  name: string;
  tip: string;
  sources: readonly ImportSource[];
  value: ImportSource[];
  status: (source: ImportSource) => SourceStatus;
  /** The source whose key was just saved here, for its "key saved" tag. */
  added: ImportSource | null;
  onToggle: (source: ImportSource) => void;
  onAddKey: (source: ImportSource) => void;
  children?: ReactNode;
}

/** One group: its small name with an ⓘ, then its cards, three to a row on a wide screen. */
function SourceGroup({
  name,
  tip,
  sources,
  value,
  status,
  added,
  onToggle,
  onAddKey,
  children,
}: GroupProps) {
  const t = useTranslations('AddJobs.sync');
  const labelId = useId();
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1">
        <span id={labelId} className={GROUP_LABEL}>
          {name}
        </span>
        <InfoTip label={t('moreAboutGroup', { group: name })} text={tip} />
      </div>
      <div
        role="group"
        aria-labelledby={labelId}
        className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3"
      >
        {sources.map((source) => (
          <SourceCard
            key={source}
            source={source}
            status={status(source)}
            checked={value.includes(source)}
            justAdded={added === source}
            onToggle={() => {
              onToggle(source);
            }}
            onAddKey={() => {
              onAddKey(source);
            }}
          />
        ))}
        {children}
      </div>
    </div>
  );
}

interface CardProps {
  source: ImportSource;
  status: SourceStatus;
  checked: boolean;
  justAdded: boolean;
  onToggle: () => void;
  onAddKey: () => void;
}

/**
 * One source: a checkbox, its name and a short hint. With no key it is greyed out and dashed,
 * its box can't be ticked, and "Add key" sits at the right of its name.
 */
function SourceCard({ source, status, checked, justAdded, onToggle, onAddKey }: CardProps) {
  const t = useTranslations('AddJobs.sync');
  const inputId = useId();
  const tipId = useId();
  const off = status === 'off';
  const name = t(`sources.${source}.name`);
  const why =
    status === 'off'
      ? t('needsKeyTip', { name })
      : status === 'shared'
        ? t('sharedKeyTip')
        : status === 'mine'
          ? t('ownKeyTip')
          : t('noKeyTip');
  return (
    <div
      title={why}
      className={`flex min-w-0 items-start gap-2 rounded-md border px-3 py-1.5 text-sm ${
        off
          ? 'border-dashed border-slate-300 bg-slate-50'
          : 'border-slate-300 bg-white has-[:checked]:border-brand-400 has-[:checked]:bg-brand-50 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand-500'
      }`}
    >
      <input
        id={inputId}
        type="checkbox"
        checked={checked && !off}
        disabled={off}
        aria-describedby={tipId}
        onChange={onToggle}
        className="mt-0.5 size-3.5 rounded border-slate-300 text-slate-900 disabled:opacity-50"
      />
      <span className="min-w-0 flex-1 leading-tight">
        <span className="flex items-center gap-2">
          <label
            htmlFor={inputId}
            className={`font-semibold ${off ? 'text-slate-500' : 'cursor-pointer text-slate-900'}`}
          >
            {name}
            {(justAdded || status === 'shared') && (
              <span className="ml-1.5 rounded-full bg-emerald-50 px-1.5 py-px text-[10px] font-semibold text-emerald-700">
                {t(status === 'shared' ? 'sharedKey' : 'keySaved')}
              </span>
            )}
          </label>
          {off && (
            <button
              type="button"
              onClick={onAddKey}
              aria-label={t('addKey.label', { name })}
              className="ml-auto shrink-0 rounded-full border border-slate-900 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-slate-900 hover:bg-slate-900 hover:text-brand-300"
            >
              {t('addKey.button')}
            </button>
          )}
        </span>
        <span className={`block text-[11px] ${off ? 'text-slate-500' : 'text-slate-600'}`}>
          {t(`sources.${source}.hint`)}
        </span>
        <span id={tipId} className="sr-only">
          {why}
        </span>
      </span>
    </div>
  );
}
