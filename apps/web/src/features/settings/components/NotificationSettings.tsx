import type { Profile } from '@jobsearch/data';
import { useMyProfile, useUpdateNotificationSettings } from '@jobsearch/data';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { InfoTip } from '../../../components/InfoTip';
import { useErrorText } from '../../../i18n/useErrorText';
import { closestFitOption, MATCH_FIT_OPTIONS } from '../../profile/schema';
import { BriefingSettings } from './BriefingSettings';
import { NoReplySettings } from './NoReplySettings';
import { CardTitle, SwitchRow } from './SettingRow';
import { WeeklySettings } from './WeeklySettings';

/** Settings > Notifications: when the 🔔 tells you about new jobs. */
export function NotificationSettings() {
  const errorText = useErrorText();
  const t = useTranslations('Settings.notify');
  const profile = useMyProfile();

  return (
    <section
      aria-labelledby="notify-heading"
      className="space-y-1 rounded-lg border border-slate-200 bg-white px-4 py-3"
    >
      <CardTitle id="notify-heading" title={t('heading')} />
      {profile.isPending ? (
        <p className="text-sm text-slate-600">…</p>
      ) : profile.isError ? (
        <p role="alert" className="text-sm text-red-700">
          {errorText(profile.error)}
        </p>
      ) : (
        // One switch per line; each saves as soon as you change it.
        <div className="divide-y divide-slate-100">
          <NotificationForm profile={profile.data} />
          <BriefingSettings profile={profile.data} />
          <WeeklySettings profile={profile.data} />
          <NoReplySettings profile={profile.data} />
          <div className="flex min-h-11 items-center gap-1.5 py-1.5 text-sm text-slate-800">
            <span>{t('interview')}</span>
            <InfoTip label={t('interview')} text={t('interviewHint')} />
            <span className="flex-1" />
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
              {t('alwaysOn')}
            </span>
          </div>
        </div>
      )}
    </section>
  );
}

/** Starts from the saved values, so it waits until the profile has loaded. */
function NotificationForm({ profile }: { profile: Profile }) {
  const errorText = useErrorText();
  const t = useTranslations('Settings.notify');
  const save = useUpdateNotificationSettings();
  const [notify, setNotify] = useState(profile.notifyNewMatches);
  const [fitMin, setFitMin] = useState<string>(closestFitOption(profile.matchFitMin));
  const store = (nextNotify: boolean, nextFit: string) => {
    save.mutate({ notifyNewMatches: nextNotify, matchFitMin: Number(nextFit) });
  };

  return (
    <div>
      <SwitchRow
        label={t('newMatches')}
        tip={`${t('newMatchesHint')} ${t('fitMinHint')}`}
        checked={notify}
        disabled={save.isPending}
        onChange={(next) => {
          setNotify(next);
          store(next, fitMin);
        }}
        extra={
          <>
            {save.isSuccess && (
              <span role="status" className="text-xs text-emerald-700">
                {t('saved')}
              </span>
            )}
            <label htmlFor="matchFitMin" className="text-xs text-slate-600">
              {t('fitMin')}
            </label>
            <select
              id="matchFitMin"
              value={fitMin}
              disabled={!notify || save.isPending}
              onChange={(event) => {
                setFitMin(event.target.value);
                store(notify, event.target.value);
              }}
              className="rounded-md border border-slate-300 bg-white px-2 py-0.5 text-sm disabled:opacity-60"
            >
              {MATCH_FIT_OPTIONS.map((fit) => (
                <option key={fit} value={fit}>
                  {t('fitOption', { fit: Number(fit) })}
                </option>
              ))}
            </select>
          </>
        }
      />
      {save.isError && (
        <p role="alert" className="pb-1 text-sm text-red-700">
          {t('saveFailed', { error: errorText(save.error) })}
        </p>
      )}
    </div>
  );
}
