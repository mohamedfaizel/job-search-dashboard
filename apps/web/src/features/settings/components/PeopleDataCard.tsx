import { useDeleteAllContacts, usePeopleEnabled, usePeopleSummary } from '@jobsearch/data';
import { Check, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { GuideTip } from '../../../components/GuideTip';
import { Icon } from '../../../components/Icon';
import { InfoTip } from '../../../components/InfoTip';
import { MoreIcon } from '../../../components/RowIcons';
import { Tip } from '../../../components/Tip';
import { TipButton } from '../../../components/TipButton';
import { useErrorText } from '../../../i18n/useErrorText';
import { BlockedListControls } from './BlockedListControls';

/**
 * Settings › Account: what People Intelligence keeps for you, and "Delete all". Shown while
 * People is on for you, and also after it is switched off for as long as anything is kept, so
 * you can always erase it. Your "do not contact" list stays after Delete all, so those people
 * are never found again.
 */
export function PeopleDataCard() {
  const t = useTranslations('Settings.account.people');
  const errorText = useErrorText();
  const on = usePeopleEnabled().data === true;
  // Asked for everyone: the server answers even when People is off for you.
  const summary = usePeopleSummary();
  const deleteAll = useDeleteAllContacts();
  const [asking, setAsking] = useState(false);
  const [open, setOpen] = useState(false);
  // Keeps the controls (and their "list is empty" line) after the list was just cleared.
  const [seenBlocked, setSeenBlocked] = useState(false);
  if ((summary.data?.blocked ?? 0) > 0 && !seenBlocked) setSeenBlocked(true);
  if (!summary.data || (!on && !summary.data.hasData)) return null;
  const { contacts, jobs, blocked } = summary.data;

  return (
    <section aria-labelledby="people-data-title" className="space-y-1 py-2">
      {/* One line: what is kept, and ⋯ opens Delete all and the "do not contact" list. */}
      <div className="flex min-h-9 flex-wrap items-center gap-1.5">
        <h2 id="people-data-title" className="text-sm font-semibold text-slate-900">
          {t('title')}
        </h2>
        <InfoTip
          label={t('title')}
          text={`${t('retention')} ${t('blocked', { count: blocked })}`}
        />
        <GuideTip id="account" />
        <span className="flex-1" />
        <TipButton
          tip={t('more')}
          tone="plain"
          onClick={() => {
            setOpen(!open);
          }}
        >
          <MoreIcon />
        </TipButton>
      </div>
      <p className="text-xs text-slate-600">{t('summary', { contacts, jobs })}</p>
      {open && (
        <div className="space-y-2 rounded-md bg-slate-50 p-3">
          {asking ? (
            <div className="flex flex-wrap items-center gap-2 rounded-md bg-red-50 p-2 text-sm text-red-900">
              <span>{t('confirm', { count: contacts })}</span>
              <TipButton
                tip={t('deleteAll')}
                tone="no"
                disabled={deleteAll.isPending}
                onClick={() => {
                  deleteAll.mutate(undefined, {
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
            <Tip text={t('deleteAllTip')}>
              <button
                type="button"
                disabled={contacts === 0}
                onClick={() => {
                  setAsking(true);
                }}
                className="rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
              >
                {t('deleteAll')}
              </button>
            </Tip>
          )}
          {(blocked > 0 || seenBlocked) && <BlockedListControls count={blocked} />}
        </div>
      )}
      {deleteAll.isError && (
        <p role="alert" className="text-sm text-red-700">
          {errorText(deleteAll.error)}
        </p>
      )}
    </section>
  );
}
