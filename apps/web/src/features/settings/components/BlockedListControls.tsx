import { useClearBlockedContacts, useUnblockEmail } from '@jobsearch/data';
import { Check, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { SubmitEvent } from 'react';
import { useState } from 'react';
import { Icon } from '../../../components/Icon';
import { Tip } from '../../../components/Tip';
import { TipButton } from '../../../components/TipButton';
import { useErrorText } from '../../../i18n/useErrorText';

const BUTTON =
  'rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50';

/**
 * Undoing "do not contact" (M5). Only codes are kept, so the list can't show names: you type
 * the email of someone you blocked to take just that address off, or clear the whole list
 * after a tick/X question. Either way the choice is yours; nothing clears it by itself.
 */
export function BlockedListControls({ count }: { count: number }) {
  const t = useTranslations('Settings.account.people');
  const errorText = useErrorText();
  const unblock = useUnblockEmail();
  const clear = useClearBlockedContacts();
  const [email, setEmail] = useState('');
  const [asking, setAsking] = useState(false);
  const error = unblock.error ?? clear.error;

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (email.trim()) unblock.mutate(email.trim());
  };

  return (
    <div className="space-y-2 border-t border-slate-200 pt-3">
      <form className="flex flex-wrap items-end gap-2" onSubmit={submit}>
        <label className="flex flex-col text-xs text-slate-600">
          {t('unblockLabel')}
          <input
            type="email"
            value={email}
            maxLength={254}
            placeholder={t('unblockPlaceholder')}
            onChange={(event) => {
              setEmail(event.target.value);
              unblock.reset();
            }}
            className="mt-1 w-64 max-w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
          />
        </label>
        <Tip text={t('unblockTip')}>
          <button
            type="submit"
            className={BUTTON}
            disabled={unblock.isPending || email.trim() === ''}
          >
            {t('unblock')}
          </button>
        </Tip>
      </form>
      {unblock.data !== undefined && (
        <p role="status" className="text-sm text-slate-700">
          {t('unblocked', { count: unblock.data })}
        </p>
      )}
      {asking ? (
        <div className="flex flex-wrap items-center gap-2 rounded-md bg-amber-50 p-2 text-sm text-slate-900">
          <span>{t('clearConfirm', { count })}</span>
          <TipButton
            tip={t('clearBlocked')}
            tone="no"
            disabled={clear.isPending}
            onClick={() => {
              clear.mutate(undefined, {
                onSuccess: () => {
                  setAsking(false);
                },
              });
            }}
          >
            <Icon icon={Check} />
          </TipButton>
          <TipButton
            tip={t('cancel')}
            tone="plain"
            onClick={() => {
              setAsking(false);
            }}
          >
            <Icon icon={X} />
          </TipButton>
        </div>
      ) : (
        <Tip text={t('clearBlockedTip')}>
          <button
            type="button"
            className={BUTTON}
            onClick={() => {
              setAsking(true);
            }}
          >
            {t('clearBlocked')}
          </button>
        </Tip>
      )}
      {clear.isSuccess && !asking && (
        <p role="status" className="text-sm text-slate-700">
          {t('cleared')}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {errorText(error)}
        </p>
      )}
    </div>
  );
}
