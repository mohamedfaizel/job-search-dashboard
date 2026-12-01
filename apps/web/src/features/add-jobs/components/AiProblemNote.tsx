import Link from 'next/link';
import { useTranslations } from 'next-intl';

/** The yellow line when your AI key failed and the free reading took over. */
export function AiProblemNote({ reason }: { reason: string }) {
  const t = useTranslations('AddJobs.auto');
  return (
    <p role="status" className="rounded-md bg-amber-50 p-2.5 text-sm text-amber-900">
      {t('aiFailed')} <span className="text-xs text-amber-800">({reason})</span>{' '}
      <Link href="/settings?tab=keys" className="font-semibold underline">
        {t('checkKey')}
      </Link>
    </p>
  );
}
