import type { JobPageDraft } from '@jobsearch/data';
import { getErrorCode, useReadJobPage } from '@jobsearch/data';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { ClaudeChromePrompt } from '../../../components/ClaudeChromePrompt';
import { InfoTip } from '../../../components/InfoTip';
import { JobHunterButton } from '../../../components/JobHunterButton';
import { Tip } from '../../../components/Tip';
import { useErrorText } from '../../../i18n/useErrorText';
import { inputClass } from './Field';

const SAVE_SELF_KEY = 'jobsearch.autoAdd.saveSelf';

/** "Save by itself" is on unless you turned it off on this browser. */
export function readSaveSelf(): boolean {
  try {
    return localStorage.getItem(SAVE_SELF_KEY) !== 'off';
  } catch {
    return true;
  }
}

function writeSaveSelf(on: boolean): void {
  try {
    localStorage.setItem(SAVE_SELF_KEY, on ? 'on' : 'off');
  } catch {
    // Private mode: the choice lasts until the page closes.
  }
}

/**
 * Auto-add from a link: the app reads the job ad page and fills in the form below. With "Save by
 * itself" on, the form saves the job straight away (with Undo).
 */
export function AutoAddBox({
  onDraft,
}: {
  onDraft: (draft: JobPageDraft, saveSelf: boolean) => Promise<void>;
}) {
  const t = useTranslations('AddJobs.auto');
  const errorText = useErrorText();
  const read = useReadJobPage();
  const [link, setLink] = useState('');
  // The link a blocked site refused, for the Claude in Chrome prompt.
  const [blockedLink, setBlockedLink] = useState('');
  const [saveSelf, setSaveSelf] = useState(readSaveSelf);

  const go = async () => {
    const url = link.trim();
    if (!url || read.isPending) return;
    setBlockedLink(url);
    const draft = await read.mutateAsync(url).catch(() => null);
    if (!draft) return;
    setLink('');
    await onDraft(draft, saveSelf);
  };

  return (
    <div className="space-y-2 rounded-lg border-2 border-brand-400 bg-brand-50 p-3">
      <div className="flex items-center gap-2">
        <label htmlFor="auto-add-url" className="text-sm font-semibold text-slate-900">
          {t('title')}
        </label>
        <InfoTip label={t('title')} text={t('tip')} />
      </div>
      <div className="flex flex-wrap gap-2">
        <input
          id="auto-add-url"
          type="url"
          inputMode="url"
          placeholder="https://"
          value={link}
          onChange={(e) => {
            setLink(e.target.value);
          }}
          onKeyDown={(e) => {
            // Enter here reads the link; it must not submit the form around it.
            if (e.key === 'Enter') {
              e.preventDefault();
              void go();
            }
          }}
          className={`${inputClass} min-w-0 flex-1 basis-56`}
        />
        <Tip text={t('buttonTip')}>
          <button
            type="button"
            disabled={read.isPending || link.trim() === ''}
            onClick={() => {
              void go();
            }}
            className="h-10 rounded-lg bg-brand-400 px-4 text-sm font-semibold text-slate-900 hover:bg-brand-300 disabled:opacity-50"
          >
            {read.isPending ? t('reading') : t('button')}
          </button>
        </Tip>
      </div>
      <div className="flex items-center gap-2 text-sm text-slate-700">
        <input
          id="auto-add-save-self"
          type="checkbox"
          checked={saveSelf}
          onChange={(e) => {
            setSaveSelf(e.target.checked);
            writeSaveSelf(e.target.checked);
          }}
          className="h-4 w-4 accent-slate-900"
        />
        <label htmlFor="auto-add-save-self">{t('saveSelf')}</label>
        <InfoTip label={t('saveSelf')} text={t('saveSelfTip')} />
      </div>
      {read.isError && (
        <p role="alert" className="rounded-md bg-red-50 p-2.5 text-sm text-red-800">
          {errorText(read.error)}
        </p>
      )}
      {getErrorCode(read.error)?.code === 'BLOCKED_SITE' && (
        <div className="space-y-2">
          <JobHunterButton />
          <ClaudeChromePrompt jobs={[{ url: blockedLink }]} />
        </div>
      )}
    </div>
  );
}
