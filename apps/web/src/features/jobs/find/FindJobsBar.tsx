import type {
  EmploymentType,
  FindForm,
  ImportSource,
  SavedSearch,
  SyncJobsInput,
  SyncJobsResult,
} from '@jobsearch/data';
import {
  AD_LANGUAGES,
  adLanguageName,
  addMore,
  chipsOf,
  countryName,
  EMPLOYMENT_TYPES,
  emptyFind,
  FIND_DAY_STEPS,
  FIND_FIRST_DAYS,
  findCountries,
  findInput,
  findProblem,
  findSavedInput,
  findSources,
  getErrorCode,
  keyedBoards,
  moreInput,
  NO_BOARD_FOR_COUNTRY,
  profileLanguageCodes,
  savedSearchToFind,
  searchOf,
  setFilterValues,
  setPostedWithinDays,
  useAppDispatch,
  useMyProfile,
  useSavedSearches,
  useSaveSearch,
  useSourceStatus,
  useSyncJobs,
  useSyncRuns,
} from '@jobsearch/data';
import { CalendarDays, Check, Plus, RotateCcw, Search, SlidersHorizontal, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useState } from 'react';
import { ChipField } from '../../../components/ChipField';
import { Icon } from '../../../components/Icon';
import { EDIT_SAVED_SEARCH } from '../../../components/quickPanelEvents';
import { SidePanel } from '../../../components/SidePanel';
import { Tip } from '../../../components/Tip';
import { useErrorText } from '../../../i18n/useErrorText';
import { CompanyPicker } from '../../add-jobs/catalog/CompanyPicker';
import { AddJobForm } from '../../add-jobs/components/AddJobForm';
import { groupPicked, pickedIn, REGIONS } from '../../add-jobs/regions';
import { splitBoards } from '../../add-jobs/schema';
import { ExtendBoards } from './ExtendBoards';
import { FindAlert, FloatingAlert } from './FindAlert';
import type { PickOption } from './MultiPick';
import { MultiPick } from './MultiPick';
import { SavedSearchMenu } from './SavedSearchMenu';

type FindTab = 'filters' | 'company' | 'manual' | 'extend';
const TABS: readonly FindTab[] = ['filters', 'company', 'manual', 'extend'];
/** "Remote" sits in the Job type list, though the API keeps it as its own switch. */
const REMOTE = 'remote';
/** The Country list's first line: no country ticked means the whole world. */
const WORLDWIDE = 'world';
/** A whole region in the Country list: "region:dach". */
const REGION = 'region:';
/** The Language list's first line: nothing ticked means every language. */
const ANY_LANGUAGE = 'any';

const BOX =
  'h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-900 shadow-sm focus:border-brand-400 focus:ring-2 focus:ring-brand-100 focus:outline-none';
const GOLD =
  'inline-flex h-9 items-center gap-1.5 rounded-lg bg-brand-400 px-3.5 text-sm font-semibold whitespace-nowrap text-black hover:bg-brand-300 disabled:opacity-50';
const SMALL_LABEL = 'block pb-0.5 text-xs font-medium text-slate-600';

/** "?edit=<id>" from a link (the Quick panel's Edit on another page). */
function editParam(): number | null {
  if (typeof window === 'undefined') return null;
  const edit = Number(new URLSearchParams(window.location.search).get('edit'));
  return Number.isInteger(edit) && edit > 0 ? edit : null;
}

function toggle<T>(list: readonly T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

/** Set once you opened Extend job search: Advanced and Extend stop glowing. */
const EXTEND_SEEN = 'jobsearch.extendSeen';

function readFlag(key: string): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function writeFlag(key: string) {
  try {
    window.localStorage.setItem(key, '1');
  } catch {
    // Private windows can block storage: it glows again next time, nothing else.
  }
}

/** The small gold dot in the corner of a glowing button. */
function GlowDot() {
  return (
    <span
      aria-hidden="true"
      className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full bg-brand-400 ring-2 ring-white"
    />
  );
}

/**
 * The search line on top of My Jobs: job title, skills, country and Posted, then Find jobs.
 * "Advanced" opens four tabs: Filters (job type, language, pay…), Companies, Add job and More
 * boards. This replaces the
 * old Job Market page: every board you can use runs by itself, so there is nothing to tick.
 */
export function FindJobsBar() {
  const t = useTranslations('Jobs.find');
  const tRegion = useTranslations('AddJobs.country.region');
  const locale = useLocale();
  const errorText = useErrorText();
  const status = useSourceStatus();
  const boards = keyedBoards(status.status, status.keys);
  const runs = useSyncRuns(1);
  const firstSearch = runs.isSuccess && runs.data.length === 0;
  const profile = useMyProfile().data;
  const searches = useSavedSearches().data ?? [];
  const sync = useSyncJobs();
  const save = useSaveSearch();
  const formId = useId();
  const dispatch = useAppDispatch();

  const [form, setForm] = useState<FindForm>(() => emptyFind(false));
  const [companies, setCompanies] = useState('');
  const [loaded, setLoaded] = useState<SavedSearch | null>(null);
  const [advanced, setAdvanced] = useState(false);
  // Advanced and Extend job search glow while you have no job board key, until you open Extend.
  const [extendSeen, setExtendSeen] = useState(() => readFlag(EXTEND_SEEN));
  const glow = !extendSeen && boards.length > 0 && boards.every((b) => b.status === 'off');
  const seeExtend = () => {
    setExtendSeen(true);
    writeFlag(EXTEND_SEEN);
  };
  const [tab, setTab] = useState<FindTab>('filters');
  const [countryQuery, setCountryQuery] = useState('');
  const [languageQuery, setLanguageQuery] = useState('');
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  // What the last search found, with what "Get more jobs" added; null once closed with ✕.
  const [shown, setShown] = useState<SyncJobsResult | null>(null);
  // Each search opens its alert again, even after you folded the last one.
  const [alertKey, setAlertKey] = useState(0);
  const [gettingMore, setGettingMore] = useState(false);
  // The error you closed with ✕; the next search shows its own again.
  const [closedError, setClosedError] = useState<unknown>(null);
  // The search last sent, so "Get more jobs" can go on with it on each board.
  const [lastInput, setLastInput] = useState<SyncJobsInput | null>(null);
  // Adjusting state while rendering, once each: the profile's job titles fill an empty line, and
  // the very first search looks back a week. Not the profile's skills: those tune your resume,
  // and here Skills only holds what you type to narrow the search.
  const [filledFromProfile, setFilledFromProfile] = useState(false);
  if (!filledFromProfile && profile) {
    setFilledFromProfile(true);
    if (!form.titles.length) {
      setForm((f) => ({ ...f, titles: profile.targetRoles }));
    }
  }
  const [daysChecked, setDaysChecked] = useState(false);
  if (!daysChecked && runs.isSuccess) {
    setDaysChecked(true);
    if (firstSearch) setForm((f) => ({ ...f, maxAgeDays: FIND_FIRST_DAYS }));
  }
  const [waitingFor, setWaitingFor] = useState(editParam);
  const load = (search: SavedSearch) => {
    const found = savedSearchToFind(search);
    setForm(found.form);
    setCompanies(found.boards.join(', '));
    setLoaded(search);
    setName(search.name);
    setProblem(null);
  };
  if (waitingFor !== null && searches.length) {
    setWaitingFor(null);
    const search = searches.find((s) => s.id === waitingFor);
    if (search) load(search);
  }
  // "Edit" in the Quick panel while My Jobs is open.
  useEffect(() => {
    const onEdit = (event: Event) => {
      const found = savedSearchToFind((event as CustomEvent<SavedSearch>).detail);
      setForm(found.form);
      setCompanies(found.boards.join(', '));
      setLoaded((event as CustomEvent<SavedSearch>).detail);
      setName((event as CustomEvent<SavedSearch>).detail.name);
      setAdvanced(true);
      setTab('filters');
    };
    window.addEventListener(EDIT_SAVED_SEARCH, onEdit);
    return () => {
      window.removeEventListener(EDIT_SAVED_SEARCH, onEdit);
    };
  }, []);

  const set = <K extends keyof FindForm>(key: K, value: FindForm[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
  };
  const companyBoards = tab === 'company' && advanced ? splitBoards(companies) : [];
  const input = () => findInput(form, findSources(boards), companyBoards);

  const find = () => {
    if (findProblem(form)) {
      setProblem(t('titlesMissing'));
      return;
    }
    setProblem(null);
    const next = input();
    setLastInput(next);
    // The table shows the same days and languages the search looked at, so old jobs and other
    // languages don't mix in.
    dispatch(setPostedWithinDays(next.maxAgeDays ?? null));
    dispatch(setFilterValues({ key: 'languages', values: next.languages ?? [] }));
    setShown(null);
    sync.mutate(next, {
      onSuccess: (result) => {
        setShown(result);
        setAlertKey((key) => key + 1);
      },
    });
  };
  // "Get more jobs": the same search on every board that had more, one after the other, each
  // from where it stopped. The alert adds up what they bring.
  const more = async (sources: ImportSource[]) => {
    if (!lastInput || !shown) return;
    setGettingMore(true);
    let total = shown;
    try {
      for (const source of sources) {
        const found = await sync.mutateAsync(moreInput(lastInput, source));
        total = addMore(total, source, found);
        setShown(total);
      }
    } catch {
      // The error shows in its own alert; what came in before it stays.
    } finally {
      setGettingMore(false);
    }
  };
  const openExtend = () => {
    setAdvanced(true);
    setTab('extend');
    seeExtend();
  };
  const saveSearch = () => {
    if (findProblem(form)) {
      setProblem(t('titlesMissing'));
      return;
    }
    if (!name.trim()) {
      setProblem(t('nameMissing'));
      return;
    }
    setProblem(null);
    const updating = loaded !== null && loaded.name === name.trim();
    save.mutate(
      {
        ...(updating ? { id: loaded.id } : {}),
        input: findSavedInput(name, form, findSources(boards), splitBoards(companies)),
      },
      {
        onSuccess: (saved) => {
          setLoaded(saved);
          setNaming(false);
        },
      },
    );
  };

  // Country: Worldwide, then whole regions (DACH, European Union…), then the common countries,
  // then every other country A to Z. Typing narrows the whole list. A region is ticked when all its
  // countries are.
  const countryList = findCountries(locale, countryQuery, form.countries);
  const typed = countryQuery.trim().toLowerCase();
  const matches = (label: string) => typed === '' || label.toLowerCase().includes(typed);
  const countryOptions: PickOption[] = [
    ...(matches(t('countryAll')) ? [{ value: WORLDWIDE, label: t('countryAll') }] : []),
    ...REGIONS.filter((region) => matches(tRegion(region.id))).map((region, i) => ({
      value: `${REGION}${region.id}`,
      label: tRegion(region.id),
      ...(i === 0 ? { heading: t('regions') } : {}),
    })),
    ...countryList.top.map(([value, label], i) => ({
      value,
      label,
      ...(i === 0 ? { heading: t('countries') } : {}),
    })),
    ...countryList.rest.map(([value, label], i) => ({
      value,
      label,
      ...(i === 0 ? { heading: t('allCountries') } : {}),
    })),
  ];
  const countriesPicked = [
    ...(form.countries.length === 0 ? [WORLDWIDE] : []),
    ...REGIONS.filter((region) => pickedIn(region, form.countries) === region.codes.length).map(
      (region) => `${REGION}${region.id}`,
    ),
    ...form.countries,
  ];
  const toggleCountry = (value: string) => {
    if (value === WORLDWIDE) {
      set('countries', []);
      return;
    }
    const region = REGIONS.find((r) => `${REGION}${r.id}` === value);
    if (!region) {
      set('countries', toggle(form.countries, value));
      return;
    }
    const whole = pickedIn(region, form.countries) === region.codes.length;
    set(
      'countries',
      whole
        ? form.countries.filter((code) => !region.codes.includes(code))
        : [...new Set([...form.countries, ...region.codes])],
    );
  };
  const oneCountry = form.countries.length === 1;
  const grouped = groupPicked(form.countries);
  const countrySummary =
    form.countries.length === 0
      ? t('countryAll')
      : oneCountry
        ? [countryName(form.countries[0] ?? '', locale), form.city.trim()]
            .filter(Boolean)
            .join(' · ')
        : grouped.regions.length > 0
          ? [
              grouped.regions.map((region) => tRegion(region.id)).join(', '),
              ...(grouped.countries.length
                ? [t('countryPlus', { count: grouped.countries.length })]
                : []),
            ].join(' ')
          : t('countryCount', { count: form.countries.length });

  const typeOptions: PickOption[] = [
    ...EMPLOYMENT_TYPES.map((type) => ({ value: type, label: t(`jobTypes.${type}`) })),
    { value: REMOTE, label: t('remote') },
  ];
  const typesPicked = [...form.jobTypes, ...(form.remote ? [REMOTE] : [])];
  const typeSummary =
    typesPicked.length === 0
      ? t('jobTypeAny')
      : typesPicked.length === 1
        ? (typeOptions.find((o) => o.value === typesPicked[0])?.label ?? '')
        : t('jobTypeCount', { count: typesPicked.length });
  const toggleType = (value: string) => {
    if (value === REMOTE) set('remote', !form.remote);
    else set('jobTypes', toggle(form.jobTypes, value as EmploymentType));
  };

  // Language of the ad: any, then the languages on your profile, then the others.
  const languageLabel = (code: string) => adLanguageName(code, locale);
  const mine = profileLanguageCodes(profile?.languages ?? []);
  const others = AD_LANGUAGES.filter((code) => !mine.includes(code));
  const lq = languageQuery.trim().toLowerCase();
  const languageMatches = (code: string) =>
    lq === '' || languageLabel(code).toLowerCase().includes(lq) || form.languages.includes(code);
  const languageOptions: PickOption[] = [
    { value: ANY_LANGUAGE, label: t('languageAny') },
    ...mine.filter(languageMatches).map((code, i) => ({
      value: code,
      label: languageLabel(code),
      ...(i === 0 ? { heading: t('languageMine') } : {}),
    })),
    ...others.filter(languageMatches).map((code, i) => ({
      value: code,
      label: languageLabel(code),
      ...(i === 0 && mine.length ? { heading: t('languageOther') } : {}),
    })),
  ];
  const languageSummary =
    form.languages.length === 0 ? t('languageAny') : form.languages.map(languageLabel).join(', ');
  const toggleLanguage = (value: string) => {
    set('languages', value === ANY_LANGUAGE ? [] : toggle(form.languages, value));
  };
  // How many filters behind Advanced are on, shown as a gold number on the button.
  const advancedCount = [
    typesPicked.length > 0,
    form.minSalaryEur !== null,
    form.excludeTitles.length > 0,
    form.languages.length > 0,
  ].filter(Boolean).length;

  const companyCount = splitBoards(companies).length;
  const findLabel =
    advanced && tab === 'company' ? t('searchCompanies', { count: companyCount }) : t('find');

  return (
    <section aria-label={t('label')} className="space-y-2">
      <form
        id={formId}
        onSubmit={(event) => {
          event.preventDefault();
          find();
        }}
        className="flex flex-wrap items-end gap-2 rounded-lg border border-slate-200 bg-white p-2.5"
      >
        <label className="min-w-48 flex-[2]">
          <span className={SMALL_LABEL}>{t('titles')}</span>
          <ChipField
            label={t('titles')}
            value={searchOf(form.titles)}
            onChange={(value) => {
              set('titles', chipsOf(value));
            }}
            placeholder={t('titlesPlaceholder')}
            morePlaceholder={t('more')}
            invalid={problem === t('titlesMissing')}
            fold={2}
          />
        </label>
        <label className="min-w-40 flex-[1.5]">
          <span className={SMALL_LABEL}>{t('skills')}</span>
          <ChipField
            label={t('skills')}
            value={searchOf(form.skills)}
            onChange={(value) => {
              set('skills', chipsOf(value));
            }}
            placeholder={t('skillsPlaceholder')}
            morePlaceholder={t('moreSkills')}
            fold={2}
          />
        </label>
        <div className="min-w-40 flex-1">
          <span className={SMALL_LABEL}>{t('country')}</span>
          <MultiPick
            label={t('country')}
            summary={countrySummary}
            options={countryOptions}
            picked={countriesPicked}
            onToggle={toggleCountry}
            search={{
              placeholder: t('countrySearch'),
              value: countryQuery,
              onChange: setCountryQuery,
            }}
            footer={
              <label className="block">
                <span className={SMALL_LABEL}>
                  {t('city')} <span className="font-normal text-slate-500">{t('cityHint')}</span>
                </span>
                <input
                  value={oneCountry ? form.city : ''}
                  disabled={!oneCountry}
                  placeholder={oneCountry ? t('cityPlaceholder') : t('cityOff')}
                  onChange={(event) => {
                    set('city', event.target.value);
                  }}
                  className={`${BOX} w-full disabled:bg-slate-100`}
                />
              </label>
            }
          />
        </div>
        <label className="w-40">
          <span className={SMALL_LABEL}>{t('posted')}</span>
          <span className="relative block">
            <Icon
              icon={CalendarDays}
              size="xs"
              className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-slate-500"
            />
            <select
              value={form.maxAgeDays}
              onChange={(event) => {
                set('maxAgeDays', Number(event.target.value));
              }}
              className={`${BOX} w-full pl-8`}
            >
              {FIND_DAY_STEPS.map((days) => (
                <option key={days} value={days}>
                  {t('postedDays', { days })}
                </option>
              ))}
            </select>
          </span>
        </label>
        <Tip text={t('findTip')}>
          <button type="submit" disabled={sync.isPending} className={GOLD}>
            <Icon icon={Search} />
            {sync.isPending ? t('finding') : findLabel}
          </button>
        </Tip>
        <Tip text={t('advancedTip')}>
          <button
            type="button"
            aria-expanded={advanced}
            onClick={() => {
              setAdvanced(!advanced);
            }}
            className={`relative inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium ${glow ? 'gold-pulse' : ''} ${
              advanced
                ? 'border-slate-900 bg-slate-900 text-brand-400'
                : 'border-slate-300 bg-white text-slate-800 hover:border-brand-400'
            }`}
          >
            <Icon icon={SlidersHorizontal} />
            {t('advanced')}
            {advancedCount > 0 && (
              <span
                aria-label={t('advancedOn', { count: advancedCount })}
                className="rounded-full bg-brand-400 px-1.5 text-xs font-semibold text-black"
              >
                {advancedCount}
              </span>
            )}
            {glow && <GlowDot />}
          </button>
        </Tip>
        <SavedSearchMenu searches={searches} loadedId={loaded?.id ?? null} onLoad={load} />
      </form>

      {advanced && (
        <SidePanel
          title={t('moreOptions')}
          wide
          closeLabel={t('moreOptionsClose')}
          onClose={() => {
            setAdvanced(false);
          }}
        >
          {/* Tabs in one row; a row too long for a phone scrolls sideways, so none is hidden. */}
          <div
            role="tablist"
            aria-label={t('tabsLabel')}
            className="-mx-4 -mt-4 mb-4 flex gap-4 overflow-x-auto overflow-y-hidden border-b border-slate-200 px-4"
          >
            {TABS.map((id) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                onClick={() => {
                  setTab(id);
                  if (id === 'extend') seeExtend();
                }}
                className={`relative inline-flex shrink-0 items-center gap-1 border-b-[3px] py-2.5 text-sm whitespace-nowrap ${id === 'extend' && glow ? 'gold-pulse' : ''} ${
                  tab === id
                    ? 'border-brand-400 font-semibold text-slate-900'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                {t(`tabs.${id}`)}
                {id === 'extend' && glow && <GlowDot />}
              </button>
            ))}
          </div>

          <div role="tabpanel" aria-label={t(`tabs.${tab}`)}>
            {tab === 'filters' && (
              <div className="flex flex-wrap items-end gap-2">
                <div className="w-40">
                  <span className={SMALL_LABEL}>{t('jobType')}</span>
                  <MultiPick
                    label={t('jobType')}
                    summary={typeSummary}
                    options={typeOptions}
                    picked={typesPicked}
                    onToggle={toggleType}
                  />
                </div>
                <div className="w-48">
                  <span className={SMALL_LABEL}>{t('language')}</span>
                  <MultiPick
                    label={t('language')}
                    summary={languageSummary}
                    options={languageOptions}
                    picked={form.languages.length ? form.languages : [ANY_LANGUAGE]}
                    onToggle={toggleLanguage}
                    search={{
                      placeholder: t('languageSearch'),
                      value: languageQuery,
                      onChange: setLanguageQuery,
                    }}
                  />
                </div>
                <label className="w-36">
                  <span className={SMALL_LABEL}>{t('minSalary')}</span>
                  <input
                    type="number"
                    min={0}
                    step={1000}
                    value={form.minSalaryEur ?? ''}
                    onChange={(event) => {
                      const value = Number(event.target.value);
                      set('minSalaryEur', event.target.value && value > 0 ? value : null);
                    }}
                    className={`${BOX} w-full`}
                  />
                </label>
                <label className="min-w-48 flex-1">
                  <span className={SMALL_LABEL}>{t('leaveOut')}</span>
                  <ChipField
                    label={t('leaveOut')}
                    value={searchOf(form.excludeTitles)}
                    onChange={(value) => {
                      set('excludeTitles', chipsOf(value));
                    }}
                    placeholder={t('leaveOutPlaceholder')}
                    morePlaceholder={t('more')}
                  />
                </label>
                <Tip text={t('reset')}>
                  <button
                    type="button"
                    aria-label={t('reset')}
                    onClick={() => {
                      setForm((f) => ({
                        ...emptyFind(firstSearch),
                        titles: f.titles,
                        skills: f.skills,
                        countries: f.countries,
                        city: f.city,
                        maxAgeDays: f.maxAgeDays,
                      }));
                    }}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                  >
                    <Icon icon={RotateCcw} />
                  </button>
                </Tip>
                {naming ? (
                  <span className="flex items-end gap-1">
                    <label>
                      <span className={SMALL_LABEL}>{t('nameLabel')}</span>
                      <input
                        value={name}
                        placeholder={t('namePlaceholder')}
                        onChange={(event) => {
                          setName(event.target.value);
                        }}
                        className={`${BOX} w-44`}
                      />
                    </label>
                    <Tip text={t('saveConfirm')}>
                      <button
                        type="button"
                        aria-label={t('saveConfirm')}
                        disabled={save.isPending}
                        onClick={saveSearch}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900 text-brand-400 hover:bg-slate-800 disabled:opacity-50"
                      >
                        <Icon icon={Check} />
                      </button>
                    </Tip>
                    <Tip text={t('saveCancel')}>
                      <button
                        type="button"
                        aria-label={t('saveCancel')}
                        onClick={() => {
                          setNaming(false);
                        }}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                      >
                        <Icon icon={X} />
                      </button>
                    </Tip>
                  </span>
                ) : (
                  <Tip text={t('saveTip')}>
                    <button
                      type="button"
                      onClick={() => {
                        setNaming(true);
                      }}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-900 bg-white px-3 text-sm font-medium text-slate-900 hover:bg-slate-50"
                    >
                      <Icon icon={Check} />
                      {t('save')}
                    </button>
                  </Tip>
                )}
              </div>
            )}
            {tab === 'company' && (
              <div className="space-y-2">
                <p className="text-sm text-slate-700">{t('companyIntro')}</p>
                <CompanyPicker inline value={companies} onChange={setCompanies} />
                <label className="block">
                  <span className={SMALL_LABEL}>{t('companyMore')}</span>
                  <ChipField
                    label={t('companyMore')}
                    value={companies}
                    onChange={setCompanies}
                    placeholder={t('companyMorePlaceholder')}
                  />
                </label>
              </div>
            )}
            {tab === 'manual' && <AddJobForm folded />}
            {tab === 'extend' && <ExtendBoards boards={boards} />}
          </div>
          {(tab === 'filters' || tab === 'company') && (
            <button
              type="submit"
              form={formId}
              disabled={sync.isPending}
              className={`${GOLD} mt-4 w-full justify-center`}
            >
              <Icon icon={Search} />
              {findLabel}
            </button>
          )}
        </SidePanel>
      )}

      {problem && (
        <p role="alert" className="text-sm text-red-700">
          {problem}
        </p>
      )}
      {save.isSuccess && !naming && (
        <p role="status" className="text-sm text-emerald-800">
          {t('saved')}
        </p>
      )}
      {save.isError && (
        <p role="alert" className="text-sm text-red-700">
          {errorText(save.error)}
        </p>
      )}
      {sync.isError && sync.error !== closedError && (
        <FloatingAlert
          tone="warn"
          pill={t('alertProblem')}
          onClose={() => {
            setClosedError(sync.error);
          }}
        >
          {getErrorCode(sync.error)?.code === NO_BOARD_FOR_COUNTRY ? (
            <NoBoard onAddKey={openExtend} />
          ) : (
            <p className="pr-8 text-red-800">{t('failed', { error: errorText(sync.error) })}</p>
          )}
        </FloatingAlert>
      )}
      {shown && (
        <FindAlert
          key={alertKey}
          result={shown}
          last={lastInput}
          busy={gettingMore || sync.isPending}
          onMore={(sources) => {
            void more(sources);
          }}
          onClose={() => {
            setShown(null);
          }}
        />
      )}
    </section>
  );
}

/** No board you can use has jobs in the country you picked: say so and offer a key. */
function NoBoard({ onAddKey }: { onAddKey: () => void }) {
  const t = useTranslations('Jobs.find');
  const tw = useTranslations('ImportWarnings');
  return (
    <div className="space-y-2 pr-8 text-sm text-amber-900">
      <p>
        <span className="font-semibold">{t('noBoard')}</span> {tw('nearbyOnly')}
      </p>
      <Tip text={t('noBoardAddKeyTip')}>
        <button
          type="button"
          onClick={onAddKey}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-900 bg-brand-400 px-3 text-sm font-semibold text-black hover:bg-brand-300"
        >
          <Icon icon={Plus} size="xs" />
          {t('noBoardAddKey')}
        </button>
      </Tip>
    </div>
  );
}
