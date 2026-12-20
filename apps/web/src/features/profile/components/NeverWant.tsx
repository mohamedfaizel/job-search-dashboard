'use client';

import { useSetSkipRules, useSkipRules } from '@jobsearch/data';
import { Check, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Icon } from '../../../components/Icon';
import { Tip } from '../../../components/Tip';
import { TipButton } from '../../../components/TipButton';
import { useErrorText } from '../../../i18n/useErrorText';
import { inputClass } from './Field';

/**
 * My profile › Jobs I never want: one list of title words for every saved search, and the
 * German switch. Alert jobs that match are skipped (My Jobs › Skipped). Each change saves at once.
 */
export function NeverWant() {
  const t = useTranslations('Profile.never');
  const errorText = useErrorText();
  const rules = useSkipRules();
  const save = useSetSkipRules();
  const [word, setWord] = useState('');
  const data = rules.data;

  if (rules.isPending) return <p className="text-sm text-slate-600">{t('loading')}</p>;
  if (!data) {
    return (
      <p role="alert" className="text-sm text-red-700">
        {errorText(rules.error)}
      </p>
    );
  }
  const clean = word.trim().toLowerCase();

  return (
    <section
      aria-labelledby="never-title"
      className="max-w-2xl space-y-4 rounded-lg border border-slate-200 bg-white p-4"
    >
      <div className="space-y-1">
        <h2 id="never-title" className="text-base font-semibold text-slate-900">
          {t('title')}
        </h2>
        <p className="text-sm text-slate-600">{t('intro')}</p>
      </div>

      <div className="space-y-2">
        <h3 className="text-sm font-medium text-slate-800">{t('words')}</h3>
        {data.words.length === 0 ? (
          <p className="text-sm text-slate-600">{t('none')}</p>
        ) : (
          <ul className="flex flex-wrap gap-1.5">
            {data.words.map((w) => (
              <li
                key={w}
                className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white py-0.5 pr-0.5 pl-2.5 text-sm text-slate-800"
              >
                {w}
                <Tip text={t('remove', { word: w })}>
                  <button
                    type="button"
                    aria-label={t('remove', { word: w })}
                    disabled={save.isPending}
                    onClick={() => {
                      save.mutate({ ...data, words: data.words.filter((x) => x !== w) });
                    }}
                    className="grid size-5 place-items-center rounded-full text-xs text-slate-500 hover:bg-red-50 hover:text-red-700"
                  >
                    <Icon icon={X} />
                  </button>
                </Tip>
              </li>
            ))}
          </ul>
        )}
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!clean) return;
            save.mutate(
              { ...data, words: [...data.words, clean] },
              {
                onSuccess: () => {
                  setWord('');
                },
              },
            );
          }}
        >
          <input
            value={word}
            onChange={(e) => {
              setWord(e.target.value);
            }}
            maxLength={60}
            aria-label={t('add')}
            placeholder={t('addPlaceholder')}
            className={`${inputClass} max-w-xs`}
          />
          <TipButton
            tip={t('addHint')}
            tone="yes"
            disabled={!clean || save.isPending}
            onClick={() => {
              // The form's Enter does the same; this is the visible ✓.
              save.mutate(
                { ...data, words: [...data.words, clean] },
                {
                  onSuccess: () => {
                    setWord('');
                  },
                },
              );
            }}
          >
            <Icon icon={Check} />
          </TipButton>
        </form>
        <p className="text-xs text-slate-500">{t('perSearch')}</p>
      </div>

      <label className="flex items-start gap-2 text-sm text-slate-800">
        <input
          type="checkbox"
          checked={data.skipGerman}
          disabled={save.isPending}
          onChange={(e) => {
            save.mutate({ ...data, skipGerman: e.target.checked });
          }}
          className="mt-0.5 h-4 w-4 accent-amber-500"
        />
        <span>
          {t('german')}
          <span className="block text-xs text-slate-500">{t('germanHint')}</span>
        </span>
      </label>

      {save.isError && (
        <p role="alert" className="text-sm text-red-700">
          {t('saveError', { error: errorText(save.error) })}
        </p>
      )}
    </section>
  );
}
