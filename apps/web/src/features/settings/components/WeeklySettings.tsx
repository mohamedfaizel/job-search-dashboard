import type { Profile } from '@jobsearch/data';
import { useSetWeeklyReport } from '@jobsearch/data';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useErrorText } from '../../../i18n/useErrorText';
import { SwitchRow } from './SettingRow';

/**
 * Settings › Notifications › Weekly report: on Sunday evening, your week in the 🔔 and as a push
 * on your phone. It saves as soon as you tick or untick it.
 */
export function WeeklySettings({ profile }: { profile: Profile }) {
  const t = useTranslations('Settings.weekly');
  const errorText = useErrorText();
  const save = useSetWeeklyReport();
  const [on, setOn] = useState(profile.weeklyReport);

  return (
    <div>
      <SwitchRow
        label={t('heading')}
        tip={`${t('on')}. ${t('onHint')}`}
        checked={on}
        disabled={save.isPending}
        onChange={(next) => {
          setOn(next);
          save.mutate(next);
        }}
        extra={
          save.isSuccess && (
            <span role="status" className="text-xs text-emerald-700">
              {t('saved')}
            </span>
          )
        }
      />
      {save.isError && (
        <p role="alert" className="pb-1 text-sm text-red-700">
          {errorText(save.error)}
        </p>
      )}
    </div>
  );
}
