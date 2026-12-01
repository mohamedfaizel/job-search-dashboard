import type { JobPageDraft, Workplace } from '@jobsearch/data';
import { useCreateJob, WORKPLACES } from '@jobsearch/data';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { jobLink } from '../../../components/NotificationBell';
import { useErrorText } from '../../../i18n/useErrorText';
import { useJobFormat } from '../../jobs/useJobFormat';
import { inputClass } from './Field';

type Draft = Omit<JobPageDraft, 'aiProblem'>;

const GOLD = 'border-brand-400 bg-brand-50';
const MISSING = 'border-2 border-dashed border-red-500';

/**
 * The + Job Hunter window when the free reading found no title or company: the form with what
 * was found (gold) and the empty box marked (red dashed). You type it in and press Save.
 */
export function CheckPageJob({ draft }: { draft: Draft }) {
  const t = useTranslations('AddFromPage.check');
  const ta = useTranslations('AddJobs');
  const f = useJobFormat();
  const errorText = useErrorText();
  const create = useCreateJob();
  const [title, setTitle] = useState(draft.title);
  const [company, setCompany] = useState(draft.companyName);
  const [city, setCity] = useState(draft.city ?? '');
  const [workplace, setWorkplace] = useState<Workplace | ''>(draft.workplace ?? '');
  const [description, setDescription] = useState(draft.description ?? '');
  const [tried, setTried] = useState(false);

  const look = (found: boolean, value: string, required = false) =>
    `${inputClass} ${found && value !== '' ? GOLD : ''} ${required && value.trim() === '' ? MISSING : ''}`;
  const missing = !draft.title ? 'title' : 'company';

  if (create.data) {
    return (
      <div
        role="status"
        className="space-y-2 rounded-md bg-emerald-50 p-3 text-sm text-emerald-900"
      >
        <p className="font-semibold">{t('saved', { title: create.data.title })}</p>
        <Link href={jobLink(create.data.id)} className="font-semibold underline">
          {t('open')}
        </Link>
      </div>
    );
  }

  return (
    <form
      noValidate
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (!title.trim() || !company.trim()) return;
        create.mutate({
          title: title.trim().slice(0, 300),
          companyName: company.trim().slice(0, 200),
          url: draft.url,
          ...(city.trim() ? { city: city.trim().slice(0, 100) } : {}),
          ...(draft.countryCode ? { countryCode: draft.countryCode } : {}),
          ...(workplace ? { workplace } : {}),
          ...(description.trim() ? { description: description.slice(0, 50_000) } : {}),
        });
      }}
    >
      <p className="rounded-md bg-amber-50 p-2.5 text-sm text-amber-900">
        {t(`almost.${missing}`)}
      </p>
      <label className="block text-sm font-medium text-slate-800">
        {ta('form.title')} *
        <input
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
          }}
          aria-invalid={tried && !title.trim() ? true : undefined}
          className={look(draft.title !== '', title, true)}
        />
      </label>
      <label className="block text-sm font-medium text-slate-800">
        {ta('form.company')} *
        <input
          value={company}
          placeholder={t('typeCompany')}
          onChange={(e) => {
            setCompany(e.target.value);
          }}
          aria-invalid={tried && !company.trim() ? true : undefined}
          className={look(draft.companyName !== '', company, true)}
        />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm font-medium text-slate-800">
          {ta('form.city')}
          <input
            value={city}
            onChange={(e) => {
              setCity(e.target.value);
            }}
            className={look(draft.city !== null, city)}
          />
        </label>
        <label className="block text-sm font-medium text-slate-800">
          {ta('form.workplace')}
          <select
            value={workplace}
            onChange={(e) => {
              setWorkplace(e.target.value as Workplace | '');
            }}
            className={look(draft.workplace !== null, workplace)}
          >
            <option value="">{ta('notSpecified')}</option>
            {WORKPLACES.map((w) => (
              <option key={w} value={w}>
                {f.workplace(w)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="block text-sm font-medium text-slate-800">
        {ta('form.description')}
        <textarea
          value={description}
          rows={5}
          onChange={(e) => {
            setDescription(e.target.value);
          }}
          className={look(draft.description !== null, description)}
        />
      </label>
      <p className="truncate text-xs text-slate-500">{draft.url}</p>
      {create.isError && (
        <p role="alert" className="rounded-md bg-red-50 p-2.5 text-sm text-red-800">
          {errorText(create.error)}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={create.isPending}
          className="h-10 rounded-lg bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
        >
          {t('save')}
        </button>
        <span className="text-xs text-slate-500">{t('goldHint')}</span>
      </div>
    </form>
  );
}
