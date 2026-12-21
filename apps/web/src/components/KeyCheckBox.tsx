'use client';

import type { ApiKeyKind } from '@jobsearch/data';
import { KEY_SIGNUP, useDeleteApiKey, useSaveApiKey, useTestApiKey } from '@jobsearch/data';
import { Check, ExternalLink, X } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useErrorText } from '../i18n/useErrorText';
import { Icon } from './Icon';
import { Tip } from './Tip';

type Result = { ok: true; credits: number | null } | { ok: false; error: string };

/**
 * One line to paste a key: "✓ Check and save" saves it, asks the service once whether it works,
 * and shows the credits left or a clear error. A key that does not work is taken out again, so it
 * never sits there unnoticed. Settings › API keys manages it later.
 */
export function KeyCheckBox({ kind, name }: { kind: ApiKeyKind; name: string }) {
  const t = useTranslations('Common.keyCheck');
  const errorText = useErrorText();
  const save = useSaveApiKey();
  const test = useTestApiKey();
  const remove = useDeleteApiKey();
  const [value, setValue] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const busy = save.isPending || test.isPending;

  const check = async () => {
    setResult(null);
    try {
      await save.mutateAsync({ kind, value: value.trim() });
      const answer = await test.mutateAsync(kind);
      if (answer.ok) {
        setValue('');
        setResult({ ok: true, credits: answer.credits });
      } else {
        remove.mutate(kind);
        setResult({ ok: false, error: answer.error ?? t('notWorking', { name }) });
      }
    } catch (error) {
      setResult({ ok: false, error: errorText(error) });
    }
  };

  return (
    <div className="space-y-2">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (value.trim()) void check();
        }}
        className="flex flex-wrap items-center gap-2"
      >
        <input
          type="password"
          autoComplete="off"
          aria-label={t('label', { name })}
          placeholder={t('placeholder', { name })}
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
          }}
          className="h-9 min-w-48 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 text-sm focus:border-brand-500 focus:ring-2 focus:ring-brand-500/30 focus:outline-none"
        />
        <Tip text={t('checkTip', { name })}>
          <button
            type="submit"
            disabled={!value.trim() || busy}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-sm font-semibold text-brand-400 hover:bg-slate-800 disabled:opacity-50"
          >
            <Icon icon={Check} />
            {busy ? t('checking') : t('check')}
          </button>
        </Tip>
        <a
          href={KEY_SIGNUP[kind]}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-sm font-medium text-amber-800 underline hover:text-amber-900"
        >
          {t('getKey')}
          <Icon icon={ExternalLink} size="xs" />
        </a>
      </form>
      {result?.ok === true && (
        <p role="status" className="flex items-center gap-1.5 text-sm text-emerald-800">
          <Icon icon={Check} />
          {result.credits === null ? t('works') : t('worksCredits', { credits: result.credits })}
        </p>
      )}
      {result?.ok === false && (
        <p role="alert" className="flex items-center gap-1.5 text-sm text-red-700">
          <Icon icon={X} />
          {result.error}
        </p>
      )}
      <p className="text-xs text-slate-500">
        <Link href="/settings?tab=keys" className="underline hover:text-slate-700">
          {t('later')}
        </Link>
      </p>
    </div>
  );
}
