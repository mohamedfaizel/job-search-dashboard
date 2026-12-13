import type { Profile } from '@jobsearch/data';
import { useSetAutoNoReply } from '@jobsearch/data';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useErrorText } from '../../../i18n/useErrorText';
import { SwitchRow } from './SettingRow';

/**
 * Settings › Notifications › No reply: an Applied job with no news for 30 days moves to No reply
 * by itself, with Undo in the 🔔. On unless you turn it off; it saves on click.
 */
export function NoReplySettings({ profile }: { profile: Profile }) {
  const t = useTranslations('Settings.noReply');
  const errorText = useErrorText();
  const save = useSetAutoNoReply();
  const [on, setOn] = useState(profile.autoNoReply);

  return (
    <div>
      <SwitchRow
        label={t('heading')}
        tip={t('hint')}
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
