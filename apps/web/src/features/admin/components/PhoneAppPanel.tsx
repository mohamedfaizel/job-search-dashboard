'use client';

import type { PhoneAppLink, PhonePlatform } from '@jobsearch/data';
import { useClearPhoneAppLink, usePhoneAppLinks, useSetPhoneAppLink } from '@jobsearch/data';
import { Check, Smartphone, X } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';
import { TipButton } from '@/components/TipButton';
import { useErrorText } from '@/i18n/useErrorText';
import { Icon } from '../../../components/Icon';

const FIELD =
  'w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm focus-visible:outline-2 focus-visible:outline-brand-500';

/** One platform's box: version, link, ✓ save and ✕ clear. */
function PlatformBox({ platform, link }: { platform: PhonePlatform; link: PhoneAppLink | null }) {
  const t = useTranslations('Admin.phone');
  const format = useFormatter();
  const errorText = useErrorText();
  const save = useSetPhoneAppLink();
  const clear = useClearPhoneAppLink();
  const [version, setVersion] = useState(link?.version ?? '');
  const [url, setUrl] = useState(link?.url ?? '');
  const [note, setNote] = useState<string | null>(null);
  const android = platform === 'ANDROID';
  const name = t(android ? 'android' : 'iphone');
  const id = platform.toLowerCase();
  const busy = save.isPending || clear.isPending;
  const error = save.error ?? clear.error;

  return (
    <div className="flex-1 rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-bold text-slate-900">
          <Icon icon={Smartphone} />
          {name}
        </h3>
        {link ? (
          <span className="text-xs font-medium text-emerald-700">● {t('shown')}</span>
        ) : (
          <span className="text-xs font-medium text-amber-700">○ {t('soon')}</span>
        )}
      </div>
      <div className="mt-3 grid grid-cols-[4.5rem_1fr] items-center gap-x-3 gap-y-2 text-sm">
        <label htmlFor={`${id}-version`}>{t('version')}</label>
        <input
          id={`${id}-version`}
          value={version}
          placeholder={t('versionPlaceholder')}
          onChange={(event) => {
            setVersion(event.target.value);
          }}
          className={`${FIELD} max-w-28`}
        />
        <label htmlFor={`${id}-url`}>{t('url')}</label>
        <input
          id={`${id}-url`}
          type="url"
          value={url}
          placeholder={t(android ? 'androidPlaceholder' : 'iphonePlaceholder')}
          onChange={(event) => {
            setUrl(event.target.value);
          }}
          className={FIELD}
        />
      </div>
      <div className="mt-3 flex items-center gap-2">
        <TipButton
          tip={t('save')}
          tone="yes"
          icon={Check}
          disabled={busy || !version.trim() || !url.trim()}
          onClick={() => {
            setNote(null);
            clear.reset();
            save.mutate(
              { platform, version, url },
              {
                onSuccess: () => {
                  setNote(t('done'));
                },
              },
            );
          }}
        />
        <TipButton
          tip={t('clear')}
          tone="no"
          icon={X}
          disabled={busy || !link}
          onClick={() => {
            setNote(null);
            save.reset();
            clear.mutate(platform, {
              onSuccess: () => {
                setVersion('');
                setUrl('');
                setNote(t('cleared'));
              },
            });
          }}
        />
        {note && (
          <span role="status" className="text-xs text-emerald-700">
            {note}
          </span>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-2 text-xs text-red-700">
          {errorText(error)}
        </p>
      )}
      {link && (
        <p className="mt-2 text-xs text-slate-500">
          {link.savedAt
            ? t('saved', {
                when: format.dateTime(new Date(link.savedAt), {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                }),
              })
            : t('fromEnv')}
        </p>
      )}
    </div>
  );
}

/**
 * Admin › Phone app: the Android and iPhone download links for About us › Get the app (and old
 * phones' "New app version" banner). Pasted after each new app build; works at once.
 */
export function PhoneAppPanel() {
  const t = useTranslations('Admin.phone');
  const errorText = useErrorText();
  const links = usePhoneAppLinks();
  if (links.isPending) return <p className="text-sm text-slate-600">{t('loading')}</p>;
  if (links.isError) {
    return (
      <p role="alert" className="text-sm text-red-700">
        {errorText(links.error)}
      </p>
    );
  }
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-600">{t('intro')}</p>
      <div className="flex flex-col gap-3 md:flex-row">
        <PlatformBox platform="ANDROID" link={links.data.android} />
        <PlatformBox platform="IOS" link={links.data.ios} />
      </div>
    </div>
  );
}
