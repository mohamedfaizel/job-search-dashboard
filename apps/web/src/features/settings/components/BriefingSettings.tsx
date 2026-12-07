import type { Profile } from '@jobsearch/data';
import { useSetBriefing } from '@jobsearch/data';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useErrorText } from '../../../i18n/useErrorText';
import { SwitchRow } from './SettingRow';

/**
 * Settings › Notifications › Morning briefing: one summary a day, in the 🔔 and as a push on
 * your phone, at the time you pick.
 */
export function BriefingSettings({ profile }: { profile: Profile }) {
  const t = useTranslations('Settings.briefing');
  const errorText = useErrorText();
  const save = useSetBriefing();
  const [on, setOn] = useState(profile.briefingOn);
  const [at, setAt] = useState(profile.briefingAt);
  // Saves on its own: the switch at once, a new time once the box holds a full time.
  const store = (nextOn: boolean, nextAt: string) => {
    if (nextAt !== '') save.mutate({ on: nextOn, at: nextAt });
  };

  return (
    <div>
      <SwitchRow
        label={t('heading')}
        tip={`${t('on')}. ${t('onHint')} ${t('phoneHint')}`}
        checked={on}
        disabled={save.isPending}
        onChange={(next) => {
          setOn(next);
          store(next, at);
        }}
        extra={
          <>
            {save.isSuccess && (
              <span role="status" className="text-xs text-emerald-700">
                {t('saved')}
              </span>
            )}
            <label htmlFor="briefing-at" className="text-xs text-slate-600">
              {t('at')}
            </label>
            <input
              id="briefing-at"
              type="time"
              required
              disabled={!on}
              value={at}
              onChange={(event) => {
                setAt(event.target.value);
                save.reset();
              }}
              onBlur={() => {
                if (at !== profile.briefingAt) store(on, at);
              }}
              className="rounded-md border border-slate-300 bg-white px-2 py-0.5 text-sm disabled:opacity-60"
            />
          </>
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
