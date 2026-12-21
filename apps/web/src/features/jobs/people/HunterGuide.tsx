'use client';

import { Lock } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { GuideTip } from '../../../components/GuideTip';
import { Icon } from '../../../components/Icon';
import { KeyCheckBox } from '../../../components/KeyCheckBox';

/**
 * The People tab without a Hunter or Brave key: a gold card with three steps to get a Hunter key
 * and a box to paste it. Search LinkedIn and Search Google below work without a key.
 */
export function HunterGuide() {
  const t = useTranslations('Jobs.peopleGuide');
  return (
    <section
      aria-labelledby="hunter-guide"
      className="space-y-2 rounded-lg border border-slate-200 border-t-4 border-t-brand-400 bg-white p-3"
    >
      <h3
        id="hunter-guide"
        className="flex items-center gap-2 text-sm font-semibold text-slate-900"
      >
        <Icon icon={Lock} size="xs" className="text-amber-600" />
        {t('title')}
        <GuideTip id="hunterKey" />
      </h3>
      <ol className="list-inside list-decimal space-y-0.5 text-sm text-slate-700">
        <li>{t('s1')}</li>
        <li>{t('s2')}</li>
        <li>{t('s3')}</li>
      </ol>
      <KeyCheckBox kind="HUNTER" name="Hunter.io" />
      <p className="text-xs text-slate-600">{t('stillWorks')}</p>
    </section>
  );
}
