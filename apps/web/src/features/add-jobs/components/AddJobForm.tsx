import { zodResolver } from '@hookform/resolvers/zod';
import type { CreateJobInput, JobPageDraft } from '@jobsearch/data';
import {
  countriesIn,
  APPLICATION_STATUSES,
  getErrorCode,
  useAddJobFromPage,
  useCreateJob,
  useUndoAddJob,
  WORKPLACES,
} from '@jobsearch/data';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { AutoHide } from '../../../components/AutoHide';
import { jobLink } from '../../../components/NotificationBell';
import { useErrorText } from '../../../i18n/useErrorText';
import { useJobFormat } from '../../jobs/useJobFormat';
import type { JobFormValues } from '../schema';
import { emptyJobForm, jobFormSchema, SENIORITIES, toCreateJobInput } from '../schema';
import { AiProblemNote } from './AiProblemNote';
import { AutoAddBox } from './AutoAddBox';
import { Field, inputClass } from './Field';

/** Seconds the Undo of an auto-added job stays. */
const UNDO_SECONDS = 10;

/** The form values a page gave, cut to the form's limits. */
function valuesFrom(draft: JobPageDraft): JobFormValues {
  return {
    ...emptyJobForm,
    title: draft.title.slice(0, 300),
    companyName: draft.companyName.slice(0, 200),
    url: draft.url,
    city: (draft.city ?? '').slice(0, 100),
    countryCode: draft.countryCode ?? '',
    workplace: draft.workplace ?? '',
    description: (draft.description ?? '').slice(0, 50_000),
  };
}

/** The note after "Save by itself", by how the page was read. */
const SAVED_TEXT = {
  JOB_INFO: 'auto.savedInfo',
  AI: 'auto.savedAi',
  PAGE: 'auto.savedPage',
} as const;

/** A job "Save by itself" just added: Undo stays for a few seconds. */
interface Undoable {
  id: string;
  title: string;
  via: JobPageDraft['via'];
  left: number;
}

/**
 * Add a job by hand: React Hook Form manages the inputs, Zod validates them. With `forJobId`
 * (opened from the Claude in Chrome prompt) Save gives that email job its full ad instead.
 */
export function AddJobForm({
  forJobId = null,
  folded = false,
}: {
  forJobId?: string | null;
  /** On My Jobs: only the link box, and the boxes to type a job in after "No link? Type it in". */
  folded?: boolean;
} = {}) {
  const errorText = useErrorText();
  const t = useTranslations('AddJobs');
  const locale = useLocale();
  const f = useJobFormat();
  const schema = useMemo(() => jobFormSchema((key, values) => t(`errors.${key}`, values)), [t]);
  const createJob = useCreateJob();
  const undoAdd = useUndoAddJob();
  const completeAd = useAddJobFromPage();
  const [savedTitle, setSavedTitle] = useState<string | null>(null);
  // Fields the last link filled in: shown in gold until you save or clear.
  const [filled, setFilled] = useState<Set<keyof JobFormValues>>(new Set());
  // Required boxes the free reading left empty: red dashed until you save or clear.
  const [missing, setMissing] = useState<Set<keyof JobFormValues>>(new Set());
  // Why your AI key failed, when the free reading took over.
  const [aiProblem, setAiProblem] = useState<string | null>(null);
  // Set while a page's job is being saved by itself, so the note can offer Undo.
  const [undoable, setUndoable] = useState<Undoable | null>(null);
  // Folded: the typing boxes open by a click, or by themselves once a link filled some in.
  const [typing, setTyping] = useState(!folded);
  const showFields = typing || filled.size > 0 || missing.size > 0;
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<JobFormValues>({
    resolver: zodResolver(schema),
    defaultValues: emptyJobForm,
  });

  // Counts the Undo down; at 0 the job stays for good.
  useEffect(() => {
    if (!undoable) return;
    const timer = setTimeout(() => {
      setUndoable((u) => (u && u.left > 1 ? { ...u, left: u.left - 1 } : null));
    }, 1000);
    return () => {
      clearTimeout(timer);
    };
  }, [undoable]);

  // The job you tried to add when the API said it is already on your list.
  const [pending, setPending] = useState<CreateJobInput | null>(null);
  /** Saves a job; `via` is set when a link's job saves by itself, so the note offers Undo. */
  const save = async (input: CreateJobInput, via?: JobPageDraft['via']) => {
    setSavedTitle(null);
    setPending(input);
    setUndoable(null);
    const job = await createJob.mutateAsync(input).catch(() => null);
    if (job) {
      setPending(null);
      setFilled(new Set());
      setMissing(new Set());
      if (via) {
        setUndoable({ id: job.id, title: f.jobName(job), via, left: UNDO_SECONDS });
      } else setSavedTitle(f.jobName(job));
      reset(emptyJobForm);
    }
  };
  /** The form as the full ad of the email job it was opened for. */
  const complete = async (values: JobFormValues, jobId: string) => {
    setSavedTitle(null);
    const result = await completeAd
      .mutateAsync({
        url: values.url.trim() || window.location.href,
        title: values.title,
        text: [values.title, values.companyName, values.city, values.description]
          .filter(Boolean)
          .join('\n'),
        jsonLd: [],
        forJobId: jobId,
      })
      .catch(() => null);
    if (!result) return;
    setFilled(new Set());
    setSavedTitle(`${result.title} · ${result.company}`);
    reset(emptyJobForm);
  };
  const onSubmit = handleSubmit((values) =>
    forJobId ? complete(values, forJobId) : save(toCreateJobInput(values)),
  );

  // A job read from a link: fill the form, then save it when "Save by itself" is on.
  const fromPage = async (draft: JobPageDraft, saveSelf: boolean) => {
    const values = valuesFrom(draft);
    reset(values);
    setSavedTitle(null);
    setUndoable(null);
    setAiProblem(draft.aiProblem ?? null);
    const empty = (['title', 'companyName'] as const).filter((key) => values[key].trim() === '');
    setMissing(new Set(empty));
    setFilled(
      new Set(
        (Object.keys(values) as (keyof JobFormValues)[]).filter(
          (key) => values[key] !== '' && values[key] !== emptyJobForm[key],
        ),
      ),
    );
    // Saves by itself only when the page gave both title and company.
    if (!saveSelf || empty.length > 0) return;
    await handleSubmit((checked) => save(toCreateJobInput(checked), draft.via))();
  };
  const gold = (name: keyof JobFormValues) =>
    missing.has(name)
      ? `${inputClass} border-2 border-dashed border-red-500`
      : filled.has(name)
        ? `${inputClass} border-brand-400 bg-brand-50`
        : inputClass;
  const known = getErrorCode(createJob.error);
  const duplicate = createJob.isError && known?.code === 'JOB_ALREADY_LISTED' ? known.params : null;

  // Props that link each input to its error message for screen readers.
  const a11y = (name: keyof JobFormValues) => ({
    id: name,
    'aria-invalid': errors[name] ? true : undefined,
    'aria-describedby': errors[name] ? `${name}-error` : undefined,
  });

  return (
    <form
      onSubmit={(e) => {
        void onSubmit(e);
      }}
      noValidate
      aria-labelledby="add-job-heading"
      className={folded ? 'space-y-3' : 'space-y-4 rounded-lg border border-slate-200 bg-white p-5'}
    >
      <h2
        id="add-job-heading"
        className={folded ? 'sr-only' : 'text-lg font-semibold text-slate-900'}
      >
        {t('form.heading')}
      </h2>

      {forJobId ? (
        <p role="note" className="rounded-md bg-brand-50 p-3 text-sm text-slate-800">
          {t('form.forEmailJob')}
        </p>
      ) : (
        <AutoAddBox onDraft={fromPage} />
      )}
      {completeAd.isError && (
        <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-800">
          {t('form.saveError', { error: errorText(completeAd.error) })}
        </p>
      )}

      {aiProblem && <AiProblemNote reason={aiProblem} />}
      {missing.size > 0 && (
        <p role="status" className="rounded-md bg-amber-50 p-2.5 text-sm text-amber-900">
          {t(missing.has('title') ? 'auto.missingTitle' : 'auto.missingCompany')}
        </p>
      )}

      {undoable && (
        <p role="status" className="rounded-md bg-emerald-50 p-3 text-sm text-emerald-800">
          {t(SAVED_TEXT[undoable.via], { title: undoable.title })}{' '}
          <button
            type="button"
            disabled={undoAdd.isPending}
            onClick={() => {
              const id = undoable.id;
              setUndoable(null);
              void undoAdd.mutateAsync(id).catch(() => null);
            }}
            className="font-semibold underline"
          >
            {t('auto.undo', { seconds: undoable.left })}
          </button>
          {' · '}
          <Link href={jobLink(undoable.id)} className="font-semibold underline">
            {t('auto.open')}
          </Link>
        </p>
      )}
      {undoAdd.isError && (
        <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-800">
          {errorText(undoAdd.error)}
        </p>
      )}

      {savedTitle && (
        <AutoHide key={createJob.submittedAt + completeAd.submittedAt}>
          <p role="status" className="rounded-md bg-emerald-50 p-3 text-sm text-emerald-800">
            {t('form.saved', { title: savedTitle })}
          </p>
        </AutoHide>
      )}
      {duplicate && pending && (
        <div
          role="alert"
          className="flex flex-col gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3.5 text-sm text-amber-900"
        >
          <p className="font-semibold">{t('form.dupTitle')}</p>
          <p>
            {t('form.dupText', {
              title: String(duplicate['title'] ?? ''),
              company: String(duplicate['company'] ?? ''),
              when: f.timeAgoInSentence(String(duplicate['addedAt'] ?? new Date().toISOString())),
            })}
          </p>
          <div className="flex flex-wrap gap-2">
            <Link
              href={jobLink(String(duplicate['id'] ?? ''))}
              className="inline-flex h-10 items-center rounded-lg bg-slate-900 px-3.5 font-semibold text-white hover:bg-slate-800"
            >
              {t('form.dupOpen')}
            </Link>
            <button
              type="button"
              disabled={createJob.isPending}
              onClick={() => {
                void save({ ...pending, allowDuplicate: true });
              }}
              className="h-10 rounded-lg border border-amber-800 px-3.5 font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
            >
              {t('form.dupAdd')}
            </button>
          </div>
        </div>
      )}
      {createJob.isError && !duplicate && (
        <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-800">
          {t('form.saveError', { error: errorText(createJob.error) })}
        </p>
      )}

      {!showFields && (
        <button
          type="button"
          onClick={() => {
            setTyping(true);
          }}
          className="text-sm font-medium text-slate-900 underline hover:text-brand-700"
        >
          {t('form.typeIt')}
        </button>
      )}
      {showFields && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label={t('form.title')} htmlFor="title" error={errors.title?.message} required>
              <input {...register('title')} {...a11y('title')} className={gold('title')} />
            </Field>
            <Field
              label={t('form.company')}
              htmlFor="companyName"
              error={errors.companyName?.message}
              required
            >
              <input
                {...register('companyName')}
                {...a11y('companyName')}
                className={gold('companyName')}
              />
            </Field>
            <Field
              label={t('form.url')}
              htmlFor="url"
              error={errors.url?.message}
              className="sm:col-span-2 lg:col-span-1"
            >
              <input
                type="url"
                placeholder="https://"
                {...register('url')}
                {...a11y('url')}
                className={gold('url')}
              />
            </Field>
            <Field label={t('form.city')} htmlFor="city" error={errors.city?.message}>
              <input {...register('city')} {...a11y('city')} className={gold('city')} />
            </Field>
            <Field
              label={t('form.country')}
              htmlFor="countryCode"
              error={errors.countryCode?.message}
            >
              <select
                {...register('countryCode')}
                {...a11y('countryCode')}
                className={gold('countryCode')}
              >
                <option value="">{t('notSpecified')}</option>
                {countriesIn(locale).map(([code, name]) => (
                  <option key={code} value={code}>
                    {name} · {code}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t('form.workplace')} htmlFor="workplace">
              <select
                {...register('workplace')}
                {...a11y('workplace')}
                className={gold('workplace')}
              >
                <option value="">{t('notSpecified')}</option>
                {WORKPLACES.map((w) => (
                  <option key={w} value={w}>
                    {f.workplace(w)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t('form.seniority')} htmlFor="seniority">
              <select {...register('seniority')} {...a11y('seniority')} className={inputClass}>
                <option value="">{t('notSpecified')}</option>
                {SENIORITIES.map((s) => (
                  <option key={s} value={s}>
                    {s.charAt(0).toUpperCase() + s.slice(1)}
                  </option>
                ))}
              </select>
            </Field>
            <Field
              label={t('form.jobFunction')}
              htmlFor="jobFunction"
              error={errors.jobFunction?.message}
              hint={t('form.functionHint')}
            >
              <input {...register('jobFunction')} {...a11y('jobFunction')} className={inputClass} />
            </Field>
            <Field label={t('form.industry')} htmlFor="industry" error={errors.industry?.message}>
              <input {...register('industry')} {...a11y('industry')} className={inputClass} />
            </Field>
            <Field
              label={t('form.skills')}
              htmlFor="skills"
              hint={t('form.skillsHint')}
              className="sm:col-span-2 lg:col-span-3"
            >
              <input {...register('skills')} {...a11y('skills')} className={inputClass} />
            </Field>
            <Field
              label={t('form.salaryMin')}
              htmlFor="salaryMinUsd"
              error={errors.salaryMinUsd?.message}
            >
              <input
                inputMode="numeric"
                {...register('salaryMinUsd')}
                {...a11y('salaryMinUsd')}
                className={inputClass}
              />
            </Field>
            <Field
              label={t('form.salaryMax')}
              htmlFor="salaryMaxUsd"
              error={errors.salaryMaxUsd?.message}
            >
              <input
                inputMode="numeric"
                {...register('salaryMaxUsd')}
                {...a11y('salaryMaxUsd')}
                className={inputClass}
              />
            </Field>
            <Field label={t('form.status')} htmlFor="applicationStatus">
              <select
                {...register('applicationStatus')}
                {...a11y('applicationStatus')}
                className={inputClass}
              >
                {APPLICATION_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {f.status(s)}
                  </option>
                ))}
              </select>
            </Field>
            <Field
              label={t('form.description')}
              htmlFor="description"
              error={errors.description?.message}
              className="sm:col-span-2 lg:col-span-3"
            >
              <textarea
                rows={6}
                {...register('description')}
                {...a11y('description')}
                className={gold('description')}
              />
            </Field>
          </div>

          <div className="flex gap-3">
            <button
              type="submit"
              disabled={isSubmitting}
              className="rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
            >
              {isSubmitting ? t('form.saving') : t('form.save')}
            </button>
            <button
              type="button"
              onClick={() => {
                reset(emptyJobForm);
                setFilled(new Set());
                setMissing(new Set());
                setAiProblem(null);
              }}
              className="rounded-md px-4 py-2 text-sm text-slate-600 hover:bg-slate-100"
            >
              {t('form.clear')}
            </button>
          </div>
        </>
      )}
    </form>
  );
}
