import {
  useDisconnectGmail,
  useGmailStatus,
  useMe,
  useMyProfile,
  useSetMailAutoStatus,
} from '@jobsearch/data';
import { X } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Icon } from '../../../components/Icon';
import { Tip } from '../../../components/Tip';
import { TipButton } from '../../../components/TipButton';
import { useErrorText } from '../../../i18n/useErrorText';
import { AlertJobsSettings } from './AlertJobsSettings';
import { DraftResultNote, draftCameBackWith, GmailDraftControls } from './GmailDraftControls';
import { GmailSendControls, SendResultNote, sendCameBackWith } from './GmailSendControls';
import { GoogleExplainer } from './GoogleExplainer';
import { CardTitle, SwitchRow } from './SettingRow';

const RESULTS = ['connected', 'denied', 'error', 'not-configured'] as const;
type Result = (typeof RESULTS)[number];

/** What Google's sign-in left in the address (?gmail=connected). Only reads: no side effects. */
function cameBackWith(): Result | null {
  if (typeof window === 'undefined') return null;
  const value = new URLSearchParams(window.location.search).get('gmail');
  return RESULTS.find((known) => known === value) ?? null;
}

/** Takes ?gmail=, ?gmailSend= and ?gmailDrafts= out of the address so a reload keeps them away. */
function clearCameBack(): void {
  const url = new URL(window.location.href);
  const keys = ['gmail', 'gmailSend', 'gmailDrafts'];
  if (!keys.some((key) => url.searchParams.has(key))) return;
  for (const key of keys) url.searchParams.delete(key);
  window.history.replaceState(null, '', url);
}

/**
 * Settings > Gmail: connect as many Gmail accounts as you like (read-only). Checking them for
 * employer replies happens on the Tracker, next to the suggestions it finds.
 */
export function GmailAccounts() {
  const errorText = useErrorText();
  const t = useTranslations('Settings.mail');
  // The .env names are for whoever runs the server; everyone else reads it isn't there.
  const isAdmin = useMe().data?.role === 'ADMIN';
  const format = useFormatter();
  const status = useGmailStatus();
  const disconnect = useDisconnectGmail();
  const [result] = useState(cameBackWith);
  const [sendResult] = useState(sendCameBackWith);
  const [draftResult] = useState(draftCameBackWith);
  // After the page has drawn: changing the address while drawing makes Next.js complain.
  useEffect(clearCameBack, []);
  // "Connect" first shows what each Google permission is for, then goes to Google.
  const [explain, setExplain] = useState(false);

  const accounts = status.data?.accounts ?? [];
  const configured = status.data?.configured ?? false;

  return (
    <section
      aria-labelledby="mail-title"
      className="space-y-2 rounded-lg border border-slate-200 bg-white px-4 py-3"
    >
      {/* Title, ⓘ and the connect button share one line; the long text sits in the ⓘ. */}
      <CardTitle
        id="mail-title"
        title={t('title')}
        tip={`${t('intro')} ${t('privacy')}`}
        guide="gmailRead"
      >
        {configured && accounts.length > 0 && !explain && (
          <Tip text={t('connectTip')}>
            <button
              type="button"
              onClick={() => {
                setExplain(true);
              }}
              className="rounded-md border border-slate-900 bg-white px-2.5 py-1 text-xs font-semibold text-slate-900 hover:bg-slate-50"
            >
              <span aria-hidden="true">+ </span>
              {t('connectAnother')}
            </button>
          </Tip>
        )}
      </CardTitle>

      {result && (
        <p
          role={result === 'connected' ? 'status' : 'alert'}
          className={`rounded-md border p-3 text-sm ${
            result === 'connected'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          {t(`result.${result}`)}
        </p>
      )}
      {sendResult && <SendResultNote result={sendResult} />}
      {draftResult && <DraftResultNote result={draftResult} />}

      {status.isPending ? (
        <p className="text-sm text-slate-600">{t('loading')}</p>
      ) : status.isError ? (
        <p role="alert" className="text-sm text-red-700">
          {t('loadFailed', { error: errorText(status.error) })}
        </p>
      ) : (
        <>
          {configured && (accounts.length === 0 || explain) && (
            <GoogleExplainer
              onCancel={
                accounts.length > 0
                  ? () => {
                      setExplain(false);
                    }
                  : undefined
              }
            />
          )}
          {accounts.length === 0 ? (
            !configured && <p className="text-sm text-slate-600">{t('none')}</p>
          ) : (
            <ul className="divide-y divide-slate-100 rounded-md border border-slate-200">
              {accounts.map((account) => (
                <li key={account.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-900">{account.email}</p>
                    <p className="text-xs text-slate-600">
                      {account.lastSyncAt
                        ? t('lastChecked', {
                            date: format.dateTime(new Date(account.lastSyncAt), {
                              dateStyle: 'medium',
                              timeStyle: 'short',
                            }),
                          })
                        : t('neverChecked')}
                    </p>
                    {account.lastError && (
                      <p role="alert" className="text-xs text-red-700">
                        {account.lastError}
                      </p>
                    )}
                  </div>
                  <GmailDraftControls account={account} />
                  <GmailSendControls account={account} />
                  <TipButton
                    tip={t('disconnectLabel', { email: account.email })}
                    tone="no"
                    disabled={disconnect.isPending}
                    onClick={() => {
                      disconnect.mutate(account.id);
                    }}
                  >
                    <Icon icon={X} />
                  </TipButton>
                </li>
              ))}
            </ul>
          )}

          {!configured && (
            <p className="text-sm text-amber-800">
              {isAdmin ? t('notConfigured') : t('notAvailable')}
            </p>
          )}
        </>
      )}
      {accounts.length > 0 && (
        <div className="divide-y divide-slate-100">
          <AutoStatus />
          <AlertJobsSettings />
        </div>
      )}
    </section>
  );
}

/** Clear emails move jobs by themselves (on by default), or only suggest. Saves on click. */
function AutoStatus() {
  const t = useTranslations('Settings.mail');
  const errorText = useErrorText();
  const profile = useMyProfile();
  const save = useSetMailAutoStatus();
  if (!profile.data) return null;
  const on = (save.isPending ? save.variables : undefined) ?? profile.data.mailAutoStatus;
  return (
    <div>
      <SwitchRow
        label={t('auto')}
        tip={t('autoHint')}
        checked={on}
        disabled={save.isPending}
        onChange={(next) => {
          save.mutate(next);
        }}
        extra={
          save.isSuccess && (
            <span role="status" className="text-xs text-emerald-700">
              {t('autoSaved')}
            </span>
          )
        }
      />
      {save.error && (
        <p role="alert" className="text-xs text-red-700">
          {errorText(save.error)}
        </p>
      )}
    </div>
  );
}
