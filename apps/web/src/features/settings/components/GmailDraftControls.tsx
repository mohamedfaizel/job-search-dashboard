import type { GmailAccount } from '@jobsearch/data';
import { GMAIL_DRAFTS_CONNECT_URL, useStopGmailDrafts } from '@jobsearch/data';
import { Check, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Icon } from '../../../components/Icon';
import { Tip } from '../../../components/Tip';
import { TipButton } from '../../../components/TipButton';
import { useErrorText } from '../../../i18n/useErrorText';

const DRAFT_RESULTS = ['connected', 'denied', 'error', 'not-configured', 'not-connected'];
export type DraftResult = (typeof DRAFT_RESULTS)[number];

/** What Google's "Allow drafts" left in the address (?gmailDrafts=connected). Only reads. */
export function draftCameBackWith(): DraftResult | null {
  if (typeof window === 'undefined') return null;
  const value = new URLSearchParams(window.location.search).get('gmailDrafts');
  return DRAFT_RESULTS.find((known) => known === value) ?? null;
}

/** The answer after "Allow drafts", gold when it worked. */
export function DraftResultNote({ result }: { result: DraftResult }) {
  const t = useTranslations('Settings.mail.drafts');
  const ok = result === 'connected';
  return (
    <p
      role={ok ? 'status' : 'alert'}
      className={`rounded-md border p-3 text-sm ${
        ok ? 'border-amber-300 bg-amber-50 text-slate-900' : 'border-red-200 bg-red-50 text-red-800'
      }`}
    >
      {t(`result.${result}`)}
    </p>
  );
}

/**
 * Under one connected address: "Follow-up drafts" with ✕ Stop drafts, or ✓ Allow drafts (a second
 * Google question, for drafts only). The app then writes follow-up emails into that address's
 * Drafts; it never sends them.
 */
export function GmailDraftControls({ account }: { account: GmailAccount }) {
  const t = useTranslations('Settings.mail.drafts');
  const errorText = useErrorText();
  const stop = useStopGmailDrafts();
  const allowed = account.draftGrantedAt !== null;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {allowed ? (
        <>
          <span className="rounded-full bg-slate-900 px-2 py-0.5 text-xs font-semibold whitespace-nowrap text-amber-300">
            {t('allowedBadge')}
          </span>
          <TipButton
            tip={t('stopLabel', { email: account.email })}
            tone="no"
            icon={X}
            disabled={stop.isPending}
            onClick={() => {
              stop.mutate(account.id);
            }}
          />
        </>
      ) : (
        <Tip text={t('allowTip')}>
          <a
            href={GMAIL_DRAFTS_CONNECT_URL}
            aria-label={t('allowLabel', { email: account.email })}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-900 bg-white px-2.5 py-1 text-xs font-semibold text-slate-900 hover:bg-slate-50"
          >
            <Icon icon={Check} size="xs" />
            {t('allow')}
          </a>
        </Tip>
      )}
      {stop.error && (
        <p role="alert" className="w-full text-xs text-red-700">
          {errorText(stop.error)}
        </p>
      )}
    </div>
  );
}
