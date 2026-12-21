'use client';

import type { DraftId } from '@jobsearch/data';
import {
  CONNECT_LIMIT,
  DEFAULT_TEMPLATES,
  TEMPLATE_PLACEHOLDERS,
  useMessageTemplates,
  useSaveMessageTemplate,
} from '@jobsearch/data';
import { Check, RotateCcw } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { AutoHide } from '../../../components/AutoHide';
import { Icon } from '../../../components/Icon';
import { Tip } from '../../../components/Tip';
import { useErrorText } from '../../../i18n/useErrorText';

const KINDS: DraftId[] = ['connect', 'recruiter', 'thanks'];
type Language = 'en' | 'de';

/**
 * My profile › Message templates: your own words for the three messages the People tab fills in
 * for each job and person. Each box starts with the app's wording; placeholders like {company}
 * are filled per job. "Reset" goes back to the app's wording.
 */
export function MessageTemplates() {
  const t = useTranslations('Profile.templates');
  const list = useMessageTemplates();
  const [language, setLanguage] = useState<Language>('en');

  if (list.isPending) return <p className="text-sm text-slate-600">{t('loading')}</p>;
  const saved = list.data ?? [];

  return (
    <section
      aria-labelledby="templates-title"
      className="space-y-4 rounded-lg border border-slate-200 bg-white p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 id="templates-title" className="text-lg font-semibold text-slate-900">
            {t('title')}
          </h2>
          <p className="max-w-3xl text-sm text-slate-600">{t('intro')}</p>
        </div>
        <div role="group" aria-label={t('language')} className="flex gap-1">
          {(['en', 'de'] as const).map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={language === id}
              onClick={() => {
                setLanguage(id);
              }}
              className={`rounded-full border px-3 py-1 text-sm ${
                language === id
                  ? 'border-slate-900 bg-slate-900 text-brand-400'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {t(`languages.${id}`)}
            </button>
          ))}
        </div>
      </div>
      <p className="text-xs text-slate-600">
        {t('placeholders')}{' '}
        {TEMPLATE_PLACEHOLDERS.map((word) => (
          <code key={word} className="mr-1 rounded bg-slate-100 px-1 py-0.5 text-[11px]">
            {`{${word}}`}
          </code>
        ))}
      </p>
      {KINDS.map((kind) => {
        const mine = saved.find((s) => s.kind === kind && s.language === language);
        return (
          <TemplateBox
            // A new box when the language changes or the saved text comes back.
            key={`${kind}-${language}-${mine?.body ?? ''}`}
            kind={kind}
            language={language}
            saved={mine?.body ?? null}
          />
        );
      })}
    </section>
  );
}

function TemplateBox({
  kind,
  language,
  saved,
}: {
  kind: DraftId;
  language: Language;
  saved: string | null;
}) {
  const t = useTranslations('Profile.templates');
  const errorText = useErrorText();
  const save = useSaveMessageTemplate();
  const fallback = DEFAULT_TEMPLATES[language][kind];
  const [text, setText] = useState(saved ?? fallback);
  const id = `template-${kind}`;
  const changed = text.trim() !== (saved ?? fallback).trim();
  const tooLong = kind === 'connect' && text.length > CONNECT_LIMIT;

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="flex items-center gap-2 text-sm font-semibold text-slate-900">
        {t(`kinds.${kind}`)}
        {saved !== null && (
          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 ring-1 ring-emerald-200">
            {t('mine')}
          </span>
        )}
      </label>
      <textarea
        id={id}
        value={text}
        rows={kind === 'connect' ? 3 : 7}
        onChange={(event) => {
          setText(event.target.value);
        }}
        className="w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm text-slate-900 focus:border-brand-500 focus:ring-2 focus:ring-brand-500/30 focus:outline-none"
      />
      <div className="flex flex-wrap items-center gap-2">
        {kind === 'connect' && (
          <span className={`text-xs ${tooLong ? 'text-amber-800' : 'text-slate-500'}`}>
            {t('connectLimit', { count: text.length, limit: CONNECT_LIMIT })}
          </span>
        )}
        <span className="ml-auto flex items-center gap-2">
          {save.isSuccess && (
            <AutoHide>
              <span role="status" className="text-xs text-emerald-700">
                {t('saved')}
              </span>
            </AutoHide>
          )}
          {saved !== null && (
            <Tip text={t('resetTip')}>
              <button
                type="button"
                disabled={save.isPending}
                onClick={() => {
                  save.mutate({ kind, language, body: '' });
                }}
                className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Icon icon={RotateCcw} size="xs" />
                {t('reset')}
              </button>
            </Tip>
          )}
          <Tip text={t('saveTip')}>
            <button
              type="button"
              disabled={save.isPending || (!changed && saved !== null)}
              onClick={() => {
                save.mutate({ kind, language, body: text });
              }}
              className="inline-flex h-8 items-center gap-1 rounded-md bg-brand-400 px-3 text-xs font-semibold text-black hover:bg-brand-300 disabled:opacity-50"
            >
              <Icon icon={Check} size="xs" />
              {t('save')}
            </button>
          </Tip>
        </span>
      </div>
      {save.isError && (
        <p role="alert" className="text-sm text-red-700">
          {errorText(save.error)}
        </p>
      )}
    </div>
  );
}
