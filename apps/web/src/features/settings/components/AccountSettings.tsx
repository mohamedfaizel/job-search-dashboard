'use client';

import {
  MY_DATA_FILE,
  useAmLastAdmin,
  useDeleteMyAccount,
  useDownloadMyData,
  useMe,
} from '@jobsearch/data';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';
import { GuideTip } from '@/components/GuideTip';
import { InfoTip } from '@/components/InfoTip';
import { DownloadIcon } from '@/components/RowIcons';
import { TipButton } from '@/components/TipButton';
import { useErrorText } from '@/i18n/useErrorText';
import { Tip } from '../../../components/Tip';
import { JobCleanupCard } from './JobCleanupCard';
import { PeopleDataCard } from './PeopleDataCard';
import { TwoStepCard } from './TwoStepCard';

/** Where you land after deleting your account: About us, with a note that it worked. */
export const AFTER_DELETE = '/about?deleted=1';

/** Hands the browser a JSON text as a file to save. */
function saveFile(text: string, name: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

/** Settings › Account: download everything the app keeps about you, or delete your account. */
export function AccountSettings({
  goAway = (to: string) => {
    window.location.assign(to);
  },
}) {
  const t = useTranslations('Settings.account');
  const errorText = useErrorText();
  const download = useDownloadMyData();
  const lastAdmin = useAmLastAdmin().data === true;
  const [asking, setAsking] = useState(false);

  return (
    // One card, one line per thing you can do; the long texts sit in the ⓘ tips.
    <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white px-4 py-1">
      <section aria-labelledby="my-data-title" className="py-2">
        <div className="flex min-h-9 items-center gap-1.5">
          <h2 id="my-data-title" className="text-sm font-semibold text-slate-900">
            {t('download.title')}
          </h2>
          <InfoTip
            label={t('download.title')}
            text={`${t('download.intro')} ${t('download.inside')} ${t('download.notInside')}`}
          />
          <GuideTip id="exportData" />
          <span className="flex-1" />
          <TipButton
            tip={download.isPending ? t('download.working') : t('download.button')}
            tone="plain"
            disabled={download.isPending}
            onClick={() => {
              download.mutate(undefined, {
                onSuccess: (text) => {
                  saveFile(text, MY_DATA_FILE);
                },
              });
            }}
          >
            <DownloadIcon />
          </TipButton>
        </div>
        {download.isError && (
          <p role="alert" className="text-sm text-red-700">
            {errorText(download.error)}
          </p>
        )}
      </section>

      <TwoStepCard />

      <JobCleanupCard />

      <PeopleDataCard />

      <section aria-labelledby="delete-me-title" className="py-2">
        <div className="flex min-h-9 items-center gap-1.5">
          <h2 id="delete-me-title" className="text-sm font-semibold text-slate-900">
            {t('delete.title')}
          </h2>
          <InfoTip label={t('delete.title')} text={t('delete.intro')} />
          <span className="flex-1" />
          {/* A red text button, not an icon: it must never be clicked by mistake. */}
          <Tip text={lastAdmin ? t('delete.lastAdmin') : t('delete.tooltip')}>
            <button
              type="button"
              disabled={lastAdmin}
              onClick={() => {
                setAsking(true);
              }}
              className="rounded-md border border-red-300 bg-white px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:border-slate-200 disabled:text-slate-400 disabled:hover:bg-white"
            >
              {t('delete.button')}
            </button>
          </Tip>
        </div>
        {lastAdmin && <p className="text-xs text-slate-600">{t('delete.lastAdmin')}</p>}
      </section>

      {asking && (
        <DeleteMeDialog
          onClose={() => {
            setAsking(false);
          }}
          onDeleted={() => {
            goAway(AFTER_DELETE);
          }}
        />
      )}
    </div>
  );
}

/**
 * "Delete your account for good?" The red button stays off until your email is typed and a
 * password is there; the server checks the password. Esc or Cancel closes it.
 */
function DeleteMeDialog({ onClose, onDeleted }: { onClose: () => void; onDeleted: () => void }) {
  const t = useTranslations('Settings.account.dialog');
  const errorText = useErrorText();
  const myEmail = useMe().data?.email ?? '';
  const remove = useDeleteMyAccount();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const first = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const ready =
    myEmail !== '' && email.trim().toLowerCase() === myEmail.toLowerCase() && password !== '';

  useEffect(() => {
    first.current?.focus();
    const closeOnEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', closeOnEsc);
    return () => {
      document.removeEventListener('keydown', closeOnEsc);
    };
  }, [onClose]);

  const field = 'w-full rounded-md border border-slate-300 px-3 py-2 font-normal';
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onSubmit={(event) => {
          event.preventDefault();
          if (ready) remove.mutate({ email, password }, { onSuccess: onDeleted });
        }}
        className="w-full max-w-md space-y-3 rounded-xl bg-white p-5 shadow-2xl"
      >
        <h2 id={titleId} className="text-lg font-semibold text-red-800">
          {t('title')}
        </h2>
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
          {(['data', 'google', 'pool', 'logout'] as const).map((key) => (
            <li key={key}>{t(`what.${key}`)}</li>
          ))}
        </ul>
        <label className="block space-y-1 text-sm font-medium text-slate-800">
          <span>{t('email')}</span>
          <input
            ref={first}
            type="email"
            autoComplete="off"
            value={email}
            placeholder={myEmail}
            onChange={(event) => {
              setEmail(event.target.value);
            }}
            className={field}
          />
        </label>
        <label className="block space-y-1 text-sm font-medium text-slate-800">
          <span>{t('password')}</span>
          <input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
            }}
            className={field}
          />
        </label>
        {remove.isError && (
          <p role="alert" className="text-sm text-red-700">
            {errorText(remove.error)}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm text-slate-800 hover:bg-slate-50"
          >
            {t('cancel')}
          </button>
          <Tip text={t('goTooltip')}>
            <button
              type="submit"
              disabled={!ready || remove.isPending}
              className="rounded-md bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50"
            >
              {remove.isPending ? t('deleting') : t('go')}
            </button>
          </Tip>
        </div>
      </form>
    </div>
  );
}
