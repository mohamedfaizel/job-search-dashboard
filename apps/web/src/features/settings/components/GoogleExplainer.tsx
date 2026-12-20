import { GMAIL_CONNECT_URL } from '@jobsearch/data';
import type { LucideIcon } from 'lucide-react';
import { CalendarDays, MailOpen, PenLine, ShieldCheck } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { GoogleG } from '../../../components/GoogleButton';
import { Icon } from '../../../components/Icon';
import { Tip } from '../../../components/Tip';

const ROWS: { id: 'read' | 'compose' | 'calendar'; icon: LucideIcon }[] = [
  { id: 'read', icon: MailOpen },
  { id: 'compose', icon: PenLine },
  { id: 'calendar', icon: CalendarDays },
];

/**
 * "How we use your Google account": shown before Google's own permission screen, so you know
 * what each of the three permissions is for. One "Continue with Google" asks for all three.
 */
export function GoogleExplainer({ onCancel }: { onCancel?: (() => void) | undefined }) {
  const t = useTranslations('Settings.google');
  return (
    <div
      role="region"
      aria-labelledby="google-explainer-title"
      className="space-y-3 rounded-md border border-amber-300 bg-amber-50/60 p-3"
    >
      <p id="google-explainer-title" className="text-sm font-semibold text-slate-900">
        {t('title')}
      </p>
      <ul className="space-y-2">
        {ROWS.map((row) => (
          <li key={row.id} className="flex gap-2">
            <Icon icon={row.icon} className="mt-0.5 shrink-0 text-amber-700" />
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-900">{t(`${row.id}.title`)}</p>
              <p className="text-xs text-slate-700">{t(`${row.id}.use`)}</p>
            </div>
          </li>
        ))}
      </ul>
      <p className="flex gap-2 text-xs text-slate-700">
        <Icon icon={ShieldCheck} size="sm" className="shrink-0 text-emerald-700" />
        {t('safe')}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Tip text={t('continueTip')}>
          <a
            href={GMAIL_CONNECT_URL}
            className="inline-flex items-center gap-2 rounded-full border border-[#747775] bg-white px-3 py-1.5 text-sm font-medium text-[#1f1f1f] hover:bg-slate-50"
          >
            <GoogleG />
            {t('continue')}
          </a>
        </Tip>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="text-xs font-medium text-slate-600 hover:underline"
          >
            {t('notNow')}
          </button>
        )}
      </div>
    </div>
  );
}
