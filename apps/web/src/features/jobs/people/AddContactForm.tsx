import { useAddContact } from '@jobsearch/data';
import { useTranslations } from 'next-intl';
import type { SubmitEvent } from 'react';
import { useState } from 'react';
import { useErrorText } from '../../../i18n/useErrorText';

const INPUT =
  'h-9 w-full rounded-lg border border-slate-300 px-2.5 text-sm focus:border-slate-900 focus:outline-none';

/**
 * Add a person you found yourself. The link is required: every person needs a source, so the
 * page can show where they came from (and so nothing is invented).
 */
export function AddContactForm({ jobId, onDone }: { jobId: string; onDone: () => void }) {
  const t = useTranslations('Jobs.people.add');
  const errorText = useErrorText();
  const add = useAddContact();
  const [name, setName] = useState('');
  const [title, setTitle] = useState('');
  const [email, setEmail] = useState('');
  const [url, setUrl] = useState('');
  const [note, setNote] = useState('');

  const submit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const optional = (value: string) => value.trim() || undefined;
    add.mutate(
      {
        jobId,
        name: name.trim(),
        title: optional(title),
        email: optional(email),
        url: url.trim(),
        note: optional(note),
      },
      { onSuccess: onDone },
    );
  };

  return (
    <form
      onSubmit={submit}
      aria-label={t('heading')}
      className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3"
    >
      <p className="text-sm font-semibold text-slate-900">{t('heading')}</p>
      <div className="grid gap-2.5 sm:grid-cols-2">
        <label className="space-y-1 text-xs text-slate-700">
          <span>{t('name')}</span>
          <input
            required
            minLength={3}
            maxLength={120}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
            }}
            className={INPUT}
          />
        </label>
        <label className="space-y-1 text-xs text-slate-700">
          <span>{t('title')}</span>
          <input
            maxLength={120}
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
            }}
            className={INPUT}
          />
        </label>
        <label className="space-y-1 text-xs text-slate-700">
          <span>{t('email')}</span>
          <input
            type="email"
            maxLength={200}
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
            }}
            className={INPUT}
          />
        </label>
        <label className="space-y-1 text-xs text-slate-700">
          <span>{t('url')}</span>
          <input
            type="url"
            required
            maxLength={2000}
            placeholder="https://"
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
            }}
            className={INPUT}
          />
        </label>
      </div>
      <label className="block space-y-1 text-xs text-slate-700">
        <span>{t('note')}</span>
        <textarea
          maxLength={400}
          rows={2}
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
          }}
          className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm focus:border-slate-900 focus:outline-none"
        />
      </label>
      <p className="text-xs text-slate-500">{t('noGuessing')}</p>
      {add.error && (
        <p role="alert" className="text-xs text-red-700">
          {errorText(add.error)}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={add.isPending}
          className="h-9 rounded-lg bg-slate-900 px-3 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
        >
          {t('save')}
        </button>
        <button
          type="button"
          onClick={onDone}
          className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50"
        >
          {t('cancel')}
        </button>
      </div>
    </form>
  );
}
