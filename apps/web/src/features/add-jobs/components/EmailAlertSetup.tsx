import type { SavedSearch } from '@jobsearch/data';
import { useAlertJobs, useAlertSetup } from '@jobsearch/data';
import { Check, Mail } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { GuideTip } from '../../../components/GuideTip';
import { Icon, OpensElsewhere } from '../../../components/Icon';
import { InfoTip } from '../../../components/InfoTip';
import { Tip } from '../../../components/Tip';

/**
 * Saved search › "Get this search by email too": one row per board. A board whose alert for
 * this search is in your Gmail shows what it brought; the others open the board's own search,
 * filled in from this one, where you press "Save as job alert". The app never opens it itself.
 */
export function EmailAlertSetup({ search }: { search: SavedSearch }) {
  const t = useTranslations('AddJobs.saved.alerts');
  const boards = useAlertSetup(search.id);
  const on = useAlertJobs().data?.on;
  const headingId = `alert-setup-${search.id}`;
  if (!boards.data) return null;
  return (
    <section aria-labelledby={headingId} className="space-y-1.5 border-t border-slate-200 pt-2">
      <p className="flex items-center gap-1">
        <span id={headingId} className="text-xs font-semibold text-slate-900">
          <Icon icon={Mail} inline />
          {t('title')}
        </span>
        <InfoTip label={t('title')} text={t('hint')} />
        <GuideTip id="emailAlerts" />
      </p>
      <ul className="space-y-1">
        {boards.data.map((board) => (
          <li key={board.board} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
            <span className="w-16 font-medium text-slate-800">{board.name}</span>
            {board.emails > 0 ? (
              <>
                <span className="font-medium text-emerald-800">
                  <Icon icon={Check} inline />
                  {t('found')}
                </span>
                <span className="text-slate-600">
                  {t('counts', { emails: board.emails, jobs: board.jobs })}
                </span>
              </>
            ) : (
              <>
                <span className="text-slate-600">{t('notSet')}</span>
                <Tip text={t('openTip', { name: board.name })}>
                  <a
                    href={board.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-md border border-slate-300 px-2 py-0.5 text-slate-800 hover:bg-slate-50"
                  >
                    {t('open', { name: board.name })}
                    <OpensElsewhere />
                  </a>
                </Tip>
              </>
            )}
          </li>
        ))}
      </ul>
      <p className="text-[11px] text-slate-600">{t('rules')}</p>
      {on === false && (
        <p className="text-[11px] text-amber-900">
          {t('off')}{' '}
          <Link href="/settings?tab=gmail" className="underline">
            {t('openSettings')}
          </Link>
        </p>
      )}
    </section>
  );
}
