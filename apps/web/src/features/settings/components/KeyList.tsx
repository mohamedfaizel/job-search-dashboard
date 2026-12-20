import type { ApiKey } from '@jobsearch/data';
import {
  useMe,
  useMyApiKeys,
  useMyMatcherResume,
  useMyPoolKey,
  usePeopleEnabled,
  useResumeMatcherStatus,
  useSetAiProvider,
} from '@jobsearch/data';
import { Check, Plus, Search, SlidersHorizontal } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { useId, useState } from 'react';
import { GuideTip } from '../../../components/GuideTip';
import { Icon } from '../../../components/Icon';
import { InfoTip } from '../../../components/InfoTip';
import { SidePanel } from '../../../components/SidePanel';
import { Tip } from '../../../components/Tip';
import { useErrorText } from '../../../i18n/useErrorText';
import { AI_CHATS } from '../../../lib/ai-chat';
import {
  AdzunaKey,
  AiKeyCard,
  BackupSwitch,
  BraveKey,
  HunterKey,
  JobHunterKeys,
  JSearchKey,
  MODELS,
} from './ApiKeys';
import type { KeyService, ServiceGroup } from './keyServices';
import { GROUPS, KEY_SERVICES, serviceById, serviceGuide } from './keyServices';
import { ResumeMatcherStatus } from './ResumeMatcherStatus';
import { SwitchRow } from './SettingRow';

/** How a service stands: the dot's colour and the word next to it. */
type Tone = 'ok' | 'off' | 'wait' | 'err';
interface Status {
  tone: Tone;
  word: string;
}

const DOT: Record<Tone, string> = {
  ok: 'bg-emerald-600',
  off: 'border-2 border-slate-400 bg-white',
  wait: 'bg-amber-500',
  err: 'bg-red-600',
};

const textButton =
  'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-sm font-semibold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-brand-500';
const manageButton = `${textButton} border-slate-300 bg-white text-slate-800 hover:bg-slate-50`;
const addButton = `${textButton} border-amber-400 bg-brand-400 text-slate-900 hover:bg-brand-300`;

/**
 * Settings > API keys. A short list of the services you use, each on one even line: logo,
 * name, a status dot with a word, what it has used, and one button. Manage opens everything for
 * that key (box, test, delete, model, limit, key pool) in a side panel, so the rows stay tidy
 * however many job boards and AIs the app gets. "Add a service" lists all the others.
 */
export function KeyList() {
  const t = useTranslations('Settings.keys');
  const l = useTranslations('Settings.keys.list');
  const errorText = useErrorText();
  const keys = useMyApiKeys();
  const view = useServiceView(keys.data ?? []);
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<ServiceGroup | 'all'>('all');
  const [managing, setManaging] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const searchId = useId();

  const open = (id: string) => {
    setAdding(false);
    setManaging(id);
  };
  const needle = query.trim().toLowerCase();
  const shown = (service: KeyService) =>
    (group === 'all' || service.group === group) &&
    (needle === '' || l(`names.${service.id}`).toLowerCase().includes(needle));
  const groups = view.groups.filter((name) => group === 'all' || name === group);
  const rows = groups.flatMap((name) => view.listed(name).filter(shown));
  // A new user with no key at all sees every service right away, not an empty list.
  const fresh = keys.isSuccess && keys.data.length === 0 && view.poolIdle;

  return (
    <section
      aria-labelledby="keys-heading"
      className="rounded-lg border border-slate-200 bg-white px-4 py-3"
    >
      <div className="flex flex-wrap items-center gap-2 pb-3">
        <h2 id="keys-heading" className="text-base font-semibold text-slate-900">
          {t('heading')}
        </h2>
        <InfoTip label={t('about', { name: t('heading') })} text={t('intro')} />
        <span className="flex-1" />
        <Tip text={l('addTip')}>
          <button
            type="button"
            className={`${textButton} border-slate-900 bg-slate-900 text-brand-400 hover:bg-slate-800`}
            onClick={() => {
              setAdding(true);
            }}
          >
            <Icon icon={Plus} />
            {l('add')}
          </button>
        </Tip>
      </div>
      <div className="flex flex-wrap items-center gap-2 pb-3">
        <label htmlFor={searchId} className="sr-only">
          {l('search')}
        </label>
        <span className="flex h-8 w-full items-center gap-1.5 rounded-md border border-slate-300 px-2 text-slate-500 sm:w-56">
          <Icon icon={Search} />
          <input
            id={searchId}
            type="search"
            value={query}
            placeholder={l('search')}
            onChange={(event) => {
              setQuery(event.target.value);
            }}
            className="min-w-0 flex-1 bg-transparent text-sm text-slate-900 outline-none"
          />
        </span>
        <GroupChips groups={view.groups} value={group} onChange={setGroup} />
      </div>

      {keys.isPending ? (
        <p className="text-sm text-slate-600">{t('loading')}</p>
      ) : keys.isError ? (
        <p role="alert" className="text-sm text-red-700">
          {t('loadFailed', { error: errorText(keys.error) })}
        </p>
      ) : (
        <div className="overflow-hidden rounded-lg border border-slate-200">
          {groups.map((name) => {
            const services = view.listed(name).filter(shown);
            if (services.length === 0 && (needle !== '' || name === 'sources')) return null;
            return (
              <div key={name} className="border-t border-slate-200 first:border-t-0">
                <GroupTitle name={name} />
                <ul aria-label={l(`groups.${name}`)}>
                  {services.map((service) => (
                    <ServiceRow
                      key={service.id}
                      service={service}
                      view={view}
                      onOpen={() => {
                        open(service.id);
                      }}
                    />
                  ))}
                </ul>
                {services.length === 0 && (
                  <p className="flex items-center gap-2 border-t border-slate-100 px-3 py-2.5 text-sm text-slate-600">
                    <span className="flex-1">{l('none')}</span>
                    <Tip text={l('addTip')}>
                      <button
                        type="button"
                        className={addButton}
                        onClick={() => {
                          setGroup(name);
                          setAdding(true);
                        }}
                      >
                        <Icon icon={Plus} />
                        {l('addKey')}
                      </button>
                    </Tip>
                  </p>
                )}
              </div>
            );
          })}
          {rows.length === 0 && needle !== '' && (
            <p className="px-3 py-3 text-sm text-slate-600">{l('nothingFound')}</p>
          )}
        </div>
      )}

      {fresh && (
        <div className="pt-4">
          <h3 className="pb-2 text-sm font-semibold text-slate-900">{l('firstTitle')}</h3>
          <Catalogue view={view} group="all" query="" onOpen={open} />
        </div>
      )}

      {adding && (
        <AddPanel
          view={view}
          start={group}
          onOpen={open}
          onClose={() => {
            setAdding(false);
          }}
        />
      )}
      {managing && (
        <ManagePanel
          service={serviceById(managing)}
          view={view}
          onClose={() => {
            setManaging(null);
          }}
        />
      )}
    </section>
  );
}

/**
 * What the page knows about each service: its saved key, its status and what it has used.
 * One place, so the list, the catalogue and the panel always agree.
 */
function useServiceView(keys: ApiKey[]) {
  const l = useTranslations('Settings.keys.list');
  const m = useTranslations('Settings.matcher');
  const people = usePeopleEnabled().data === true;
  const pool = useMyPoolKey().data;
  const inUse = useMe().data?.aiProvider ?? 'ANTHROPIC';
  const matcher = useResumeMatcherStatus();
  const isAdmin = useMe().data?.role === 'ADMIN';
  const ready = matcher.data?.reachable ?? false;
  const resume = useMyMatcherResume();

  const saved = (service: KeyService) =>
    keys.find((key) => service.kind !== undefined && key.kind === service.kind) ?? null;
  const lent = pool?.state === 'APPROVED';
  const waiting = pool?.state === 'PENDING';

  const status = (service: KeyService): Status => {
    if (service.always) return { tone: 'ok', word: l('status.always') };
    if (service.matcher) {
      if (matcher.isPending) return { tone: 'wait', word: m('checking') };
      if (ready) return { tone: 'ok', word: m('running') };
      // Only an admin can start it, so only an admin sees it as a red problem.
      return isAdmin
        ? { tone: 'err', word: m('notRunning') }
        : { tone: 'off', word: m('unavailable') };
    }
    const key = saved(service);
    if (key?.limitReached) return { tone: 'err', word: l('status.limit') };
    if (key) return { tone: 'ok', word: l('status.connected') };
    if (service.kind === 'JOBHUNTER' && lent) return { tone: 'ok', word: l('status.lent') };
    if (service.kind === 'JOBHUNTER' && waiting) return { tone: 'wait', word: l('status.waiting') };
    return { tone: 'off', word: l('status.notSet') };
  };

  /** Shown on your list: what has a key (or a lent one), needs none, or is the AI in use. */
  const listed = (group: ServiceGroup) =>
    KEY_SERVICES.filter(
      (service) =>
        service.group === group &&
        (service.always === true ||
          service.matcher === true ||
          service.ai === inUse ||
          status(service).tone !== 'off'),
    );

  return {
    groups: GROUPS.filter((group) => group !== 'people' || people),
    keys,
    saved,
    status,
    listed,
    inUse,
    /** No key lent and no request waiting. */
    poolIdle: !lent && !waiting,
    /** For Resume-Matcher's line: your resume's state, e.g. "Ready". */
    resumeState: ready && resume.data ? m(`states.${resume.data.state}`) : null,
  };
}
type ServiceView = ReturnType<typeof useServiceView>;

/** The small black and gold tile with the service's letters (grey until it has a key). */
function Logo({ service, on }: { service: KeyService; on: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-extrabold ${
        on ? 'bg-slate-900 text-brand-400' : 'bg-slate-200 text-slate-500'
      }`}
    >
      {service.initials}
    </span>
  );
}

/** A coloured dot and the word for it: "Connected", "Not set"… */
export function StatusDot({ status }: { status: Status }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-xs whitespace-nowrap ${
        status.tone === 'off' ? 'text-slate-500' : 'text-slate-700'
      }`}
    >
      <span
        aria-hidden="true"
        className={`h-2.5 w-2.5 shrink-0 rounded-full ${DOT[status.tone]}`}
      />
      {status.word}
    </span>
  );
}

/** A group's small title, with its ⓘ. People finder also says its free sources always run. */
function GroupTitle({ name }: { name: ServiceGroup }) {
  const l = useTranslations('Settings.keys.list');
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 bg-slate-50 px-3 pt-2 pb-1.5">
      <h3 className="text-xs font-bold tracking-wide text-slate-600 uppercase">
        {l(`groups.${name}`)}
      </h3>
      <InfoTip label={l(`groups.${name}`)} text={l(`groupTips.${name}`)} />
      {name === 'people' && (
        <span className="ml-auto text-xs text-emerald-800">
          <Icon icon={Check} inline size="xs" />
          {l('peopleFree')}
        </span>
      )}
    </div>
  );
}

/** What a service has used, for the row: credits, this month's requests, the model. */
function Usage({ service, view }: { service: KeyService; view: ServiceView }) {
  const l = useTranslations('Settings.keys.list');
  const t = useTranslations('Settings.keys');
  const key = view.saved(service);
  if (service.always) return <span className="text-xs text-slate-600">{l('noKey')}</span>;
  if (service.matcher) {
    return view.resumeState ? (
      <span className="truncate text-xs text-slate-600">{view.resumeState}</span>
    ) : null;
  }
  if (!key) return <span className="text-xs text-slate-400">—</span>;
  if (key.credits !== null) {
    return <span className="text-xs text-slate-600">{t('credits', { count: key.credits })}</span>;
  }
  if (service.kind === 'JSEARCH') {
    const limit = key.monthlyLimit ?? 200;
    const used = key.usedThisMonth ?? 0;
    return (
      <span className="flex items-center gap-2 text-xs whitespace-nowrap text-slate-600">
        <span
          role="progressbar"
          aria-label={t('jsearch.used')}
          aria-valuemin={0}
          aria-valuemax={limit}
          aria-valuenow={used}
          className="h-1.5 w-12 overflow-hidden rounded-full bg-slate-200"
        >
          <span
            className={`block h-full ${key.limitReached ? 'bg-red-500' : 'bg-brand-400'}`}
            style={{ width: `${Math.min(100, Math.round((used / limit) * 100))}%` }}
          />
        </span>
        {l('used', { used, limit })}
      </span>
    );
  }
  if (service.ai) {
    return (
      <span className="truncate font-mono text-xs text-slate-600">
        {key.model ?? MODELS[service.ai].default}
      </span>
    );
  }
  return <span className="text-xs text-slate-400">—</span>;
}

/** One service on one line. On a phone the status and use go under the name. */
function ServiceRow({
  service,
  view,
  onOpen,
}: {
  service: KeyService;
  view: ServiceView;
  onOpen: () => void;
}) {
  const l = useTranslations('Settings.keys.list');
  const status = view.status(service);
  const name = l(`names.${service.id}`);
  const on = status.tone !== 'off';
  return (
    <li className="grid min-h-13 grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-x-3 border-t border-slate-100 px-3 py-2 sm:grid-cols-[2rem_minmax(0,1fr)_8.5rem_10rem_7rem]">
      <span className="row-span-2 sm:row-span-1">
        <Logo service={service} on={on} />
      </span>
      <span className="flex min-w-0 items-center gap-2">
        <span className="truncate text-sm font-semibold text-slate-900">{name}</span>
        <GuideTip id={serviceGuide(service)} label={l('guide', { name })} prefer="below" />
        {service.ai === view.inUse && (
          <span className="shrink-0 rounded-full bg-brand-400 px-2 py-px text-[11px] font-bold text-slate-900">
            {l('inUse')}
          </span>
        )}
      </span>
      {/* On a phone the status and use sit under the name; on a computer each has its column. */}
      <span className="col-start-2 row-start-2 flex min-w-0 items-center gap-2 sm:contents">
        <span className="sm:col-start-3 sm:row-start-1">
          <StatusDot status={status} />
        </span>
        <span className="min-w-0 truncate sm:col-start-4 sm:row-start-1">
          <Usage service={service} view={view} />
        </span>
      </span>
      <span className="col-start-3 row-span-2 row-start-1 justify-self-end sm:col-start-5 sm:row-span-1">
        {!service.always && (
          <ServiceButton
            name={name}
            manage={on || service.matcher === true}
            short="phone"
            onClick={onOpen}
          />
        )}
      </span>
    </li>
  );
}

/** Manage (a service you use) or a gold "Add key" (one without a key). */
function ServiceButton({
  name,
  manage,
  short,
  onClick,
}: {
  name: string;
  manage: boolean;
  /** Only the icon for Manage, as in a catalogue card or on a phone. */
  short: 'always' | 'phone';
  onClick: () => void;
}) {
  const l = useTranslations('Settings.keys.list');
  if (!manage) {
    return (
      <Tip text={l('addKeyTip', { name })}>
        <button
          type="button"
          aria-label={l('addKeyLabel', { name })}
          className={addButton}
          onClick={onClick}
        >
          <Icon icon={Plus} />
          {l('addKey')}
        </button>
      </Tip>
    );
  }
  return (
    <Tip text={l('manageTip', { name })}>
      <button
        type="button"
        aria-label={l('manageLabel', { name })}
        className={manageButton}
        onClick={onClick}
      >
        <Icon icon={SlidersHorizontal} />
        {short === 'phone' && <span className="hidden sm:inline">{l('manage')}</span>}
      </button>
    </Tip>
  );
}

/** All, Job sources, AI, People finder: one is picked. */
function GroupChips({
  groups,
  value,
  onChange,
}: {
  groups: ServiceGroup[];
  value: ServiceGroup | 'all';
  onChange: (value: ServiceGroup | 'all') => void;
}) {
  const l = useTranslations('Settings.keys.list');
  const options: (ServiceGroup | 'all')[] = ['all', ...groups];
  return (
    <div role="radiogroup" aria-label={l('filter')} className="flex flex-wrap gap-1.5">
      {options.map((option) => (
        <Tip text={l('filterTip')} key={option}>
          <button
            type="button"
            role="radio"
            aria-checked={value === option}
            onClick={() => {
              onChange(option);
            }}
            className="rounded-full border border-slate-300 bg-white px-2.5 py-0.5 text-xs text-slate-700 hover:bg-slate-50 aria-checked:border-slate-900 aria-checked:bg-slate-900 aria-checked:font-bold aria-checked:text-brand-400"
          >
            {option === 'all' ? l('all') : l(`groups.${option}`)}
          </button>
        </Tip>
      ))}
    </div>
  );
}

/** Every service as a card, by group: Added, Always on, or an "Add key" button. */
function Catalogue({
  view,
  group,
  query,
  onOpen,
}: {
  view: ServiceView;
  group: ServiceGroup | 'all';
  query: string;
  onOpen: (id: string) => void;
}) {
  const l = useTranslations('Settings.keys.list');
  const needle = query.trim().toLowerCase();
  const groups = view.groups.filter((name) => group === 'all' || name === group);
  const match = (service: KeyService) =>
    !service.matcher &&
    (needle === '' ||
      l(`names.${service.id}`).toLowerCase().includes(needle) ||
      l(`desc.${service.id}`).toLowerCase().includes(needle));
  const found = groups.flatMap((name) =>
    KEY_SERVICES.filter((service) => service.group === name && match(service)),
  );
  if (found.length === 0) return <p className="text-sm text-slate-600">{l('nothingFound')}</p>;
  return (
    <div className="@container space-y-3">
      {groups.map((name) => {
        const services = KEY_SERVICES.filter((service) => service.group === name && match(service));
        if (services.length === 0) return null;
        return (
          <div key={name}>
            <h3 className="pb-1.5 text-xs font-bold tracking-wide text-slate-600 uppercase">
              {l(`groups.${name}`)}
            </h3>
            <ul
              aria-label={l('allIn', { group: l(`groups.${name}`) })}
              className="grid gap-2 @xl:grid-cols-2"
            >
              {services.map((service) => (
                <CatalogueCard
                  key={service.id}
                  service={service}
                  view={view}
                  onOpen={() => {
                    onOpen(service.id);
                  }}
                />
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

function CatalogueCard({
  service,
  view,
  onOpen,
}: {
  service: KeyService;
  view: ServiceView;
  onOpen: () => void;
}) {
  const l = useTranslations('Settings.keys.list');
  const status = view.status(service);
  const name = l(`names.${service.id}`);
  const on = status.tone !== 'off';
  const action: ReactNode = service.always ? (
    <StatusDot status={status} />
  ) : (
    <ServiceButton name={name} manage={on} short="always" onClick={onOpen} />
  );
  return (
    <li className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-2.5 py-2">
      <Logo service={service} on={on} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-slate-900">{name}</span>
        <span className="block text-xs text-slate-600">{l(`desc.${service.id}`)}</span>
        {on && !service.always && (
          <span className="block pt-0.5">
            <StatusDot status={status} />
          </span>
        )}
      </span>
      {action}
    </li>
  );
}

/** "Add a service": search and filter every service, then add its key. */
function AddPanel({
  view,
  start,
  onOpen,
  onClose,
}: {
  view: ServiceView;
  start: ServiceGroup | 'all';
  onOpen: (id: string) => void;
  onClose: () => void;
}) {
  const l = useTranslations('Settings.keys.list');
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState(start);
  const searchId = useId();
  return (
    <SidePanel title={l('add')} wide closeLabel={l('close')} onClose={onClose}>
      <div className="space-y-3">
        <label htmlFor={searchId} className="sr-only">
          {l('searchAll')}
        </label>
        <span className="flex h-8 items-center gap-1.5 rounded-md border border-slate-300 px-2 text-slate-500">
          <Icon icon={Search} />
          <input
            id={searchId}
            type="search"
            value={query}
            placeholder={l('searchAll')}
            onChange={(event) => {
              setQuery(event.target.value);
            }}
            className="min-w-0 flex-1 bg-transparent text-sm text-slate-900 outline-none"
          />
        </span>
        <GroupChips groups={view.groups} value={group} onChange={setGroup} />
        <Catalogue view={view} group={group} query={query} onOpen={onOpen} />
      </div>
    </SidePanel>
  );
}

/** Manage one service: its key box with test, change, delete and its own extras. */
function ManagePanel({
  service,
  view,
  onClose,
}: {
  service: KeyService;
  view: ServiceView;
  onClose: () => void;
}) {
  const l = useTranslations('Settings.keys.list');
  return (
    <SidePanel
      title={l(`names.${service.id}`)}
      note={view.status(service).word}
      closeLabel={l('close')}
      onClose={onClose}
    >
      <div className="space-y-3">
        <p className="text-sm text-slate-600">{l(`desc.${service.id}`)}</p>
        {service.ai && <UseThisAi service={service} view={view} />}
        <ServiceBox service={service} view={view} />
      </div>
    </SidePanel>
  );
}

/** The switch that makes this AI the one the app uses. */
function UseThisAi({ service, view }: { service: KeyService; view: ServiceView }) {
  const l = useTranslations('Settings.keys.list');
  const t = useTranslations('Settings.keys.ai');
  const pick = useSetAiProvider();
  const ai = service.ai ?? 'ANTHROPIC';
  return (
    <div className="rounded-lg border border-slate-200 px-3">
      <SwitchRow
        label={l('useThisAi')}
        tip={`${l('useThisAiTip')} ${t('chatOpens', { chat: AI_CHATS[ai].name })}`}
        checked={view.inUse === ai}
        disabled={view.inUse === ai || pick.isPending}
        onChange={(on) => {
          if (on) pick.mutate(ai);
        }}
      />
      {/* Any other AI with a key can stand in for your AI when it is out for the day. */}
      <BackupSwitch keys={view.keys} provider={view.inUse} backup={ai} />
    </div>
  );
}

/** The key box for this service: the same one the Job Market and first-login setup use. */
function ServiceBox({ service, view }: { service: KeyService; view: ServiceView }) {
  const saved = view.saved(service);
  if (service.matcher) return <ResumeMatcherStatus />;
  if (service.ai) return <AiKeyCard provider={service.ai} saved={saved} />;
  switch (service.kind) {
    case 'JOBHUNTER':
      return <JobHunterKeys saved={saved} />;
    case 'JSEARCH':
      return <JSearchKey saved={saved} />;
    case 'ADZUNA':
      return <AdzunaKey saved={saved} />;
    case 'HUNTER':
      return <HunterKey saved={saved} />;
    case 'BRAVE':
      return <BraveKey saved={saved} />;
    default:
      return null;
  }
}
