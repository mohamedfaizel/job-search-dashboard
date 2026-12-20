import { zodResolver } from '@hookform/resolvers/zod';
import type { ApiKey, SavedSearch } from '@jobsearch/data';
import {
  autopilotOn,
  EMPLOYMENT_TYPES,
  useMyProfile,
  useSaveSearch,
  useSetAutopilot,
  useSourceStatus,
  useSyncJobs,
} from '@jobsearch/data';
import {
  Bookmark,
  ChevronDown,
  Download,
  Rocket,
  SlidersHorizontal,
  UserRound,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { ChipField } from '../../../components/ChipField';
import { GuideTip } from '../../../components/GuideTip';
import { Icon } from '../../../components/Icon';
import { InfoTip } from '../../../components/InfoTip';
import { Tip } from '../../../components/Tip';
import { useErrorText } from '../../../i18n/useErrorText';
import { useDismiss } from '../../../lib/use-dismiss';
import { useJobFormat } from '../../jobs/useJobFormat';
import { CompanyPicker } from '../catalog/CompanyPicker';
import { useDateTime } from '../format';
import type { SyncFormValues } from '../schema';
import {
  defaultSyncForm,
  oneCountry,
  orderSources,
  pickedSources,
  savedSearchToForm,
  syncFormSchema,
  toSavedSearchInput,
  toSyncJobsInput,
} from '../schema';
import { useWarningText } from '../useWarningText';
import { CountrySelect } from './CountrySelect';
import { ChipCheckbox, Field, GROUP_LABEL, inputClass } from './Field';
import { SourceCounts } from './SourceCounts';
import { SourcePicker } from './SourcePicker';
import { TitleIdeas } from './TitleIdeas';

/** The ad languages you can filter by, named in your language. */
const LANGUAGES = ['en', 'de'] as const;

/** The chips of one group, wrapping onto more lines when they don't fit. */
const CHIP_ROW = 'flex flex-wrap items-center gap-1.5';

/** Adds a value to a list, or takes it out. */
function toggle<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

interface Props {
  /** A saved search to start from. Saving with the same name updates it. */
  loaded?: SavedSearch | null;
}

/**
 * Pull fresh postings into the database, and save searches to reuse. Kept short: help texts sit
 * behind ⓘ, on/off filters are chips, the page settings fold into one button, and Save and
 * Import share one bar at the bottom.
 */
export function SyncPanel({ loaded = null }: Props) {
  const errorText = useErrorText();
  const t = useTranslations('AddJobs');
  const warningText = useWarningText();
  const f = useJobFormat();
  const dateTime = useDateTime();
  const languagesId = useId();
  const typesId = useId();
  const filtersId = useId();
  const schema = useMemo(() => syncFormSchema((key, values) => t(`errors.${key}`, values)), [t]);
  const sync = useSyncJobs();
  const save = useSaveSearch();
  const setAutopilot = useSetAutopilot();
  // "Do it" on the set-up ring's Autopilot step opens /jobs/add?setup=autopilot: the search is
  // filled from your profile and saved with Autopilot on.
  const [autopilotSetup] = useState(
    () =>
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('setup') === 'autopilot',
  );
  const [name, setName] = useState(loaded?.name ?? (autopilotSetup ? t('sync.autopilotName') : ''));
  const [nameError, setNameError] = useState<string | null>(null);
  const updating = loaded !== null && name.trim() === loaded.name;
  const { data: profile } = useMyProfile();
  const hasProfile = Boolean(
    profile && (profile.targetRoles.length || profile.skills.length || profile.locations.length),
  );
  const {
    register,
    handleSubmit,
    control,
    setValue,
    formState: { errors },
  } = useForm<SyncFormValues>({
    resolver: zodResolver(schema),
    defaultValues: loaded ? savedSearchToForm(loaded) : defaultSyncForm,
  });

  // Every ticked source; the first is the run's main source.
  const sources = useWatch({ control, name: 'sources' });
  const picked = orderSources(sources);
  const source = picked[0] ?? 'JOBHUNTER';
  // A source with no key can't be ticked: once your keys are known, untick those, and start on
  // the Arbeitsagentur when nothing is left (say, no JobsPipe token yet).
  const sourceStatus = useSourceStatus();
  const keys = sourceStatus.keys;
  const checkedKeys = useRef(false);
  useEffect(() => {
    if (!sourceStatus.ready || checkedKeys.current) return;
    checkedKeys.current = true;
    const usable = sources.filter((s) => sourceStatus.status(s) !== 'off');
    if (usable.length === sources.length) return;
    setValue('sources', usable.length ? usable : ['ARBEITSAGENTUR']);
  }, [sourceStatus, sources, setValue]);
  // Only JobHunter costs credits, and only it reads skills, languages and salary.
  const noCredits = !picked.includes('JOBHUNTER');
  const boards = picked.includes('COMPANY_BOARDS');
  // JSearch: your own key, one page of up to 10 jobs (1 request) a search, and one country.
  const jsearch = source === 'JSEARCH';
  const jsearchKey = keys.find((key) => key.kind === 'JSEARCH') ?? null;
  // Sources that read everything in one go have no page size or page count to set.
  const pagedRun = picked.includes('JOBHUNTER') || picked.includes('ARBEITSAGENTUR');
  const boardsText = useWatch({ control, name: 'boards' });
  const titlesText = useWatch({ control, name: 'titles' });
  const [pageSize, maxPages, maxAgeDays] = useWatch({
    control,
    name: ['pageSize', 'maxPages', 'maxAgeDays'],
  });
  const maxCredits = Number(pageSize) * Number(maxPages);

  // The page settings fold into one button to keep the form short; a mistake in them opens it.
  const [pageSettingsOpen, setPageSettingsOpen] = useState(false);
  const pageSettingsRef = useRef<HTMLDetailsElement>(null);
  const closePageSettings = useCallback(() => {
    setPageSettingsOpen(false);
  }, []);
  // A click outside the page settings (or Esc) folds them away, like any other pop-up.
  useDismiss(pageSettingsOpen, pageSettingsRef, closePageSettings);
  const pageSettingsError = Boolean(errors.maxAgeDays ?? errors.pageSize ?? errors.maxPages);

  // "Continue import" repeats the last search from where it stopped, with the same page settings.
  const lastInput = sync.variables;
  const continueCredits = (lastInput?.pageSize ?? 0) * (lastInput?.maxPages ?? 0);
  const lastSources = lastInput
    ? pickedSources({
        source: lastInput.source ?? 'JOBHUNTER',
        extraSources: lastInput.extraSources ?? [],
      })
    : [];
  const lastWasJSearch = lastSources.length === 1 && lastSources[0] === 'JSEARCH';
  const lastFree = !lastSources.includes('JOBHUNTER');

  const onSubmit = handleSubmit((values) => {
    sync.mutate(toSyncJobsInput(values));
  });

  const onSave = handleSubmit((values) => {
    if (!name.trim()) {
      setNameError(t('errors.name'));
      return;
    }
    setNameError(null);
    save.mutate(
      {
        ...(updating ? { id: loaded.id } : {}),
        input: toSavedSearchInput(name, values),
      },
      {
        onSuccess: (saved) => {
          if (autopilotSetup) setAutopilot.mutate(autopilotOn(saved));
        },
      },
    );
  });

  /** Copies the roles, skills and places from the profile page into the search. */
  const fillFromProfile = () => {
    if (!profile) return;
    const fill = (field: 'titles' | 'skills' | 'locations', values: string[]) => {
      if (values.length) setValue(field, values.join(', '), { shouldValidate: true });
    };
    fill('titles', profile.targetRoles);
    fill('skills', profile.skills);
    fill('locations', profile.locations);
  };

  // The Autopilot set-up fills the search from your profile once, as soon as it has loaded.
  const filledForSetup = useRef(false);
  useEffect(() => {
    if (!autopilotSetup || !profile || filledForSetup.current) return;
    filledForSetup.current = true;
    fillFromProfile();
  });

  const a11y = (field: keyof SyncFormValues) => ({
    id: `sync-${field}`,
    'aria-invalid': errors[field] ? true : undefined,
    'aria-describedby': errors[field] ? `sync-${field}-error` : undefined,
  });

  return (
    <form
      onSubmit={(e) => {
        void onSubmit(e);
      }}
      noValidate
      aria-labelledby="sync-heading"
      className="rounded-lg border border-slate-200 bg-white"
    >
      <div className="space-y-3 p-3 sm:p-4">
        <h2 id="sync-heading" className="sr-only">
          {t(
            jsearch
              ? 'sync.headingJSearch'
              : boards
                ? 'sync.headingBoards'
                : noCredits
                  ? 'sync.headingFree'
                  : 'sync.heading',
          )}
        </h2>

        <fieldset className="space-y-2">
          <legend className="sr-only">{t('sync.source')}</legend>
          <div className="flex min-h-8 flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <span aria-hidden="true" className={GROUP_LABEL}>
                {t('sync.source')}
              </span>
              <InfoTip
                label={t('moreAbout', { field: t('sync.source') })}
                text={t(
                  jsearch
                    ? 'sync.introJSearch'
                    : boards
                      ? 'sync.introBoards'
                      : noCredits
                        ? 'sync.introFree'
                        : 'sync.intro',
                )}
              />
            </div>
            {hasProfile && (
              <button
                type="button"
                onClick={fillFromProfile}
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-slate-300 px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Icon icon={UserRound} size="xs" />
                {t('sync.fillProfile')}
              </button>
            )}
          </div>
          <Controller
            control={control}
            name="sources"
            render={({ field }) => (
              <SourcePicker
                value={field.value}
                onChange={field.onChange}
                error={errors.sources?.message}
              />
            )}
          />
        </fieldset>

        {boards && (
          <div className="space-y-2">
            <Field
              label={t('sync.boards')}
              htmlFor="sync-boards"
              error={errors.boards?.message}
              tip={t('sync.boardsHint')}
              required
            >
              <input
                placeholder={t('sync.boardsPlaceholder')}
                {...register('boards')}
                {...a11y('boards')}
                className={inputClass}
              />
            </Field>
            <CompanyPicker
              value={boardsText}
              onChange={(text) => {
                setValue('boards', text, { shouldValidate: Boolean(errors.boards) });
              }}
            />
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Field
            label={t('sync.titles')}
            htmlFor="sync-titles"
            error={errors.titles?.message}
            tip={t('sync.titlesTip')}
            required
            className="col-span-2 lg:col-span-1"
          >
            {/* Titles are chips; the form still holds them as one comma list. */}
            <ChipField
              id="sync-titles"
              value={titlesText}
              onChange={(text) => {
                setValue('titles', text, { shouldValidate: Boolean(errors.titles) });
              }}
              invalid={Boolean(errors.titles)}
              describedBy={errors.titles ? 'sync-titles-error' : undefined}
              inputClassName="py-1.5 text-sm"
            />
            <TitleIdeas
              value={titlesText}
              onChange={(text) => {
                setValue('titles', text, { shouldValidate: Boolean(errors.titles) });
              }}
            />
          </Field>
          {!noCredits && (
            <Field label={t('sync.skills')} htmlFor="sync-skills" tip={t('sync.skillsHint')}>
              <input {...register('skills')} {...a11y('skills')} className={inputClass} />
            </Field>
          )}
          {(!noCredits || picked.some(oneCountry)) && (
            <Field
              label={t('sync.countries')}
              htmlFor="sync-countryCodes"
              error={errors.countryCodes?.message}
              tip={t(noCredits ? 'sync.countryJSearchHint' : 'sync.countriesHint')}
            >
              <Controller
                control={control}
                name="countryCodes"
                render={({ field }) => (
                  <CountrySelect
                    id="sync-countryCodes"
                    value={field.value}
                    onChange={field.onChange}
                    invalid={Boolean(errors.countryCodes)}
                    describedBy={errors.countryCodes ? 'sync-countryCodes-error' : undefined}
                  />
                )}
              />
            </Field>
          )}
          <Field
            label={t('sync.locations')}
            htmlFor="sync-locations"
            tip={t('sync.locationsHint')}
            className="col-span-2 lg:col-span-1"
          >
            <input
              placeholder={t('sync.locationsPlaceholder')}
              {...register('locations')}
              {...a11y('locations')}
              className={inputClass}
            />
          </Field>
        </div>

        {/* One row per group: the name in a fixed column, its chips beside it, so they line up. */}
        <div className="grid gap-x-3 gap-y-2 rounded-md border border-slate-100 bg-slate-50 p-3 sm:grid-cols-[10rem_minmax(0,1fr)] sm:items-center">
          {!noCredits && (
            <Controller
              control={control}
              name="languages"
              render={({ field }) => (
                <>
                  <div className="flex items-center gap-1">
                    <span id={languagesId} className={GROUP_LABEL}>
                      {t('sync.adLanguage')}
                    </span>
                    <InfoTip
                      label={t('moreAbout', { field: t('sync.adLanguage') })}
                      text={t('sync.languagesHint')}
                    />
                  </div>
                  <div role="group" aria-labelledby={languagesId} className={CHIP_ROW}>
                    {LANGUAGES.map((code) => (
                      <ChipCheckbox
                        key={code}
                        label={f.language(code)}
                        checked={field.value.includes(code)}
                        onChange={() => {
                          field.onChange(toggle(field.value, code));
                        }}
                      />
                    ))}
                  </div>
                </>
              )}
            />
          )}
          <Controller
            control={control}
            name="employmentTypes"
            render={({ field }) => (
              <>
                <div className="flex items-center gap-1">
                  <span id={typesId} className={GROUP_LABEL}>
                    {t('sync.jobType')}
                  </span>
                  <InfoTip
                    label={t('moreAbout', { field: t('sync.jobType') })}
                    text={t('sync.jobTypeHint')}
                  />
                </div>
                <div role="group" aria-labelledby={typesId} className={CHIP_ROW}>
                  {EMPLOYMENT_TYPES.filter(
                    (type) =>
                      source !== 'ARBEITSAGENTUR' || type === 'full-time' || type === 'part-time',
                  ).map((type) => (
                    <ChipCheckbox
                      key={type}
                      label={t(`jobTypes.${type}`)}
                      checked={field.value.includes(type)}
                      onChange={() => {
                        field.onChange(toggle(field.value, type));
                      }}
                    />
                  ))}
                </div>
              </>
            )}
          />
          <span id={filtersId} className={GROUP_LABEL}>
            {t('sync.filters')}
          </span>
          <div role="group" aria-labelledby={filtersId} className={CHIP_ROW}>
            <ChipCheckbox label={t('sync.remoteOnly')} {...register('remoteOnly')} />
            {!boards && (
              <span className="inline-flex items-center gap-1">
                <ChipCheckbox label={t('sync.onlyNew')} {...register('onlyNew')} />
                <InfoTip
                  label={t('moreAbout', { field: t('sync.onlyNew') })}
                  text={t('sync.onlyNewHint')}
                />
              </span>
            )}
            {!noCredits && (
              <span className="inline-flex items-center gap-1">
                <ChipCheckbox label={t('sync.skipGerman')} {...register('skipFluentGerman')} />
                <InfoTip
                  label={t('moreAbout', { field: t('sync.skipGerman') })}
                  text={t('sync.skipGermanHint')}
                />
              </span>
            )}
          </div>
        </div>

        {/* Skip titles, min salary and the page settings share one 12-column row. */}
        <div className="grid gap-3 sm:grid-cols-12 sm:items-end">
          <Field
            label={t('sync.excludeTitles')}
            htmlFor="sync-excludeTitles"
            tip={t('sync.excludeHint')}
            className={noCredits ? 'sm:col-span-8' : 'sm:col-span-5'}
          >
            <input
              placeholder={t('sync.excludePlaceholder')}
              {...register('excludeTitles')}
              {...a11y('excludeTitles')}
              className={inputClass}
            />
          </Field>
          {!noCredits && (
            <Field
              label={t('sync.minSalary')}
              htmlFor="sync-minSalaryEur"
              error={errors.minSalaryEur?.message}
              tip={t('sync.minSalaryHint')}
              className="sm:col-span-3"
            >
              <input
                inputMode="numeric"
                placeholder={t('sync.minSalaryPlaceholder')}
                {...register('minSalaryEur')}
                {...a11y('minSalaryEur')}
                className={inputClass}
              />
            </Field>
          )}
          <details
            ref={pageSettingsRef}
            open={pageSettingsOpen || pageSettingsError}
            onToggle={(e) => {
              setPageSettingsOpen(e.currentTarget.open);
            }}
            className="group relative sm:col-span-4"
          >
            <summary className="flex h-[34px] w-full cursor-pointer list-none items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:border-slate-500 [&::-webkit-details-marker]:hidden">
              <Icon icon={SlidersHorizontal} size="xs" />
              <span className="sr-only">{t('sync.pageSettings')}</span>
              {!pagedRun
                ? t('sync.pageSummaryBoards', { days: maxAgeDays })
                : t('sync.pageSummary', {
                    days: maxAgeDays,
                    size: pageSize,
                    pages: Number(maxPages) || 0,
                  })}
              <Icon
                icon={ChevronDown}
                size="xs"
                className="transition-transform group-open:rotate-180"
              />
            </summary>
            <div className="absolute right-0 z-30 mt-1 grid w-72 gap-3 rounded-lg border border-slate-200 bg-white p-3 shadow-lg sm:w-96 sm:grid-cols-3">
              <Field
                label={t('sync.maxAge')}
                htmlFor="sync-maxAgeDays"
                error={errors.maxAgeDays?.message}
              >
                <input
                  inputMode="numeric"
                  {...register('maxAgeDays')}
                  {...a11y('maxAgeDays')}
                  className={inputClass}
                />
              </Field>
              {pagedRun && (
                <>
                  <Field
                    label={t('sync.pageSize')}
                    htmlFor="sync-pageSize"
                    error={errors.pageSize?.message}
                  >
                    <input
                      inputMode="numeric"
                      {...register('pageSize')}
                      {...a11y('pageSize')}
                      aria-describedby={
                        errors.pageSize
                          ? 'sync-pageSize-error sync-pageSize-hint'
                          : 'sync-pageSize-hint'
                      }
                      className={inputClass}
                    />
                  </Field>
                  <Field
                    label={t('sync.maxPages')}
                    htmlFor="sync-maxPages"
                    error={errors.maxPages?.message}
                  >
                    <input
                      inputMode="numeric"
                      {...register('maxPages')}
                      {...a11y('maxPages')}
                      className={inputClass}
                    />
                  </Field>
                  {/* Helper text under the fields, not a tooltip, so nothing covers the inputs. */}
                  <p id="sync-pageSize-hint" className="text-xs text-slate-600 sm:col-span-3">
                    {t('sync.pageSizeHint')}
                  </p>
                </>
              )}
            </div>
          </details>
        </div>

        {picked.includes('JSEARCH') && jsearchKey && <JSearchCost saved={jsearchKey} />}

        {sync.isError && (
          <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-800">
            {t('importFailed', { error: errorText(sync.error) })}
          </p>
        )}
        {sync.data && (
          <div
            role="status"
            className="space-y-1 rounded-md bg-emerald-50 p-3 text-sm text-emerald-800"
          >
            <p>
              {sync.data.resumed && t('sync.resumed')}
              {sync.data.newSince && !sync.data.resumed
                ? t('sync.since', { date: dateTime(sync.data.newSince) })
                : ''}
              {sync.data.fetched === 0
                ? t('sync.noNew')
                : t(sync.data.updated > 0 ? 'sync.fetchedUpdated' : 'sync.fetched', {
                    jobs: t('jobs', { count: sync.data.fetched }),
                    created: sync.data.created,
                    updated: sync.data.updated,
                  })}
            </p>
            {Boolean(sync.data.merged) && (
              <p>{t('sync.merged', { count: sync.data.merged ?? 0 })}</p>
            )}
            {sync.data.bySource && sync.data.bySource.length > 0 && (
              <SourceCounts counts={sync.data.bySource} />
            )}
            {sync.data.totalAvailable !== null && !sync.data.resumed && (
              <p>{t('sync.total', { jobs: t('jobs', { count: sync.data.totalAvailable }) })}</p>
            )}
            {lastWasJSearch ? (
              <p>
                {t('sync.jsUsed', {
                  left: sync.data.creditsRemaining ?? 0,
                  limit: jsearchKey?.monthlyLimit ?? 200,
                })}
              </p>
            ) : lastInput && lastFree ? (
              <p>{t('sync.usedFree')}</p>
            ) : (
              <p>
                {t('sync.used', { credits: t('credits', { count: sync.data.creditsCharged }) })}
                {sync.data.jobsAlreadyPaid > 0 &&
                  t('sync.alreadyPaid', { jobs: t('jobs', { count: sync.data.jobsAlreadyPaid }) })}
                {sync.data.creditsRemaining !== null &&
                  t('sync.left', { count: sync.data.creditsRemaining })}
                .
              </p>
            )}
            {sync.data.warnings.length > 0 && (
              <div className="text-amber-900">
                <p className="font-medium">{t('sync.warnings')}</p>
                <ul className="list-disc pl-5">
                  {sync.data.warnings.map((warning) => (
                    <li key={warning}>{warningText(warning)}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
        {sync.data?.hasMore && lastInput && (
          <div className="flex flex-wrap items-center gap-3 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            <p>{t('sync.moreWaiting')}</p>
            <Tip text={lastWasJSearch ? t('sync.continueJSearchTip') : undefined}>
              <button
                type="button"
                disabled={sync.isPending}
                onClick={() => {
                  sync.mutate({ ...lastInput, resume: true });
                }}
                className="rounded-md bg-amber-600 px-3 py-1.5 font-medium text-white hover:bg-amber-700 disabled:opacity-50"
              >
                {lastWasJSearch
                  ? t('sync.continueJSearch')
                  : lastFree
                    ? t('sync.continueFree')
                    : t('sync.continueUpTo', { credits: t('credits', { count: continueCredits }) })}
              </button>
            </Tip>
          </div>
        )}
      </div>

      {/* Save and Import stay in sight at the bottom of the screen while the form scrolls. */}
      <div className="sticky bottom-[var(--tabbar)] z-20 space-y-1 rounded-b-lg border-t border-slate-200 bg-slate-50/95 px-3 py-2 backdrop-blur sm:px-4">
        <div className="flex flex-wrap items-center gap-2">
          <label
            htmlFor="save-name"
            className="sr-only text-xs font-semibold text-slate-700 sm:not-sr-only"
          >
            {t('sync.saveAs')}
          </label>
          <span className="hidden sm:inline-flex">
            <InfoTip
              label={t('moreAbout', { field: t('sync.saveAs') })}
              text={t('sync.saveAsHint')}
            />
            <GuideTip id="saveSearch" />
          </span>
          <input
            id="save-name"
            value={name}
            placeholder={t('sync.namePlaceholder')}
            aria-invalid={nameError ? true : undefined}
            aria-describedby={nameError ? 'save-name-error' : undefined}
            onChange={(e) => {
              setName(e.target.value);
            }}
            className="block h-8 min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2.5 text-sm aria-[invalid=true]:border-red-500 sm:w-56 sm:flex-none"
          />
          <button
            type="button"
            disabled={save.isPending}
            aria-label={updating ? t('sync.update') : t('sync.save')}
            data-tip={updating ? t('sync.update') : t('sync.save')}
            onClick={() => {
              void onSave();
            }}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-brand-400 bg-brand-50 px-3 text-xs font-semibold text-slate-900 hover:bg-brand-100 disabled:opacity-50"
          >
            <Icon icon={Bookmark} size="xs" />
            <span className="hidden sm:inline">{updating ? t('sync.update') : t('sync.save')}</span>
          </button>
          <button
            type="submit"
            disabled={sync.isPending}
            className="inline-flex h-9 basis-full items-center justify-center gap-1.5 rounded-md bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-black disabled:opacity-50 sm:ml-auto sm:basis-auto"
          >
            <Icon icon={Download} />
            {sync.isPending
              ? t('importing')
              : Number.isFinite(maxCredits) && !noCredits
                ? t('sync.importUpTo', { count: maxCredits })
                : t('sync.import')}
          </button>
        </div>
        {nameError && (
          <p id="save-name-error" role="alert" className="text-xs text-red-700">
            {nameError}
          </p>
        )}
        {save.isError && (
          <p role="alert" className="text-xs text-red-700">
            {t('sync.saveError', { error: errorText(save.error) })}
          </p>
        )}
        {save.isSuccess && (
          <p className="text-xs text-emerald-700">{t('sync.saved', { name: save.data.name })}</p>
        )}
        {autopilotSetup && (
          <p className="text-xs text-slate-700">
            <Icon icon={Rocket} size="xs" inline />
            {setAutopilot.isSuccess ? t('sync.autopilotOn') : t('sync.autopilotSetup')}
          </p>
        )}
      </div>
    </form>
  );
}

/**
 * What a JSearch search will use, before you press Import: 1 request of this month's limit.
 * Turns amber near the limit and red when it is used up.
 */
function JSearchCost({ saved }: { saved: ApiKey }) {
  const t = useTranslations('AddJobs');
  const limit = saved.monthlyLimit ?? 200;
  const used = saved.usedThisMonth ?? 0;
  if (saved.limitReached) {
    return (
      <p role="alert" className="rounded-md bg-red-50 p-2 text-xs text-red-800">
        {t('sync.jsUsedUp')}
      </p>
    );
  }
  const left = Math.max(0, limit - used - 1);
  const almost = used >= Math.ceil(limit * 0.9);
  return (
    <p
      className={`rounded-md p-2 text-xs ${almost ? 'bg-amber-50 text-amber-900' : 'bg-brand-50 text-slate-800'}`}
    >
      {almost
        ? t('sync.jsAlmost', { used, limit, left: limit - used })
        : t('sync.jsCost', { left, limit })}
    </p>
  );
}
