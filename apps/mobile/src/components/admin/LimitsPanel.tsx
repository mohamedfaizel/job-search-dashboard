import type { AppSettings, AppSettingsChange } from '@jobsearch/data';
import { useAppSettings, useUpdateAppSettings } from '@jobsearch/data';
import { Check } from 'lucide-react-native';
import { useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { useErrorText } from '../../lib/useErrorText';
import { Card, TabState, tabStyles as s } from '../job/parts';
import { ErrorLine } from '../me/form';
import { TipButton } from '../ui/TipButton';
import { SwitchRow } from './parts';

/** The number limits, with the web's names: label and hint keys in AdminPanels.limits. */
const NUMBERS = [
  ['dailyCreditCap', 'cap'],
  ['maxSavedSearches', 'max'],
  ['aiRunningPerUser', 'aiRunning'],
  ['waitingJobsPerUser', 'waiting'],
] as const;

type NumberKey = (typeof NUMBERS)[number][0];

/** One number: type it, then ✓ saves it. */
function NumberRow({
  label,
  hint,
  value,
  busy,
  onSave,
}: {
  label: string;
  hint: string;
  value: number;
  busy: boolean;
  onSave: (value: number) => void;
}) {
  const t = useTranslations('Admin');
  const [text, setText] = useState(String(value));
  const number = Number(text);
  const ok = text.trim() !== '' && Number.isInteger(number) && number >= 0 && number !== value;
  return (
    <View style={{ gap: 4 }}>
      <Text style={s.label}>{label}</Text>
      <View style={s.row}>
        <TextInput
          accessibilityLabel={label}
          accessibilityHint={hint}
          keyboardType="number-pad"
          value={text}
          onChangeText={setText}
          style={[s.input, { flex: 1 }]}
        />
        <TipButton
          label={t('saveNumber', { what: label })}
          tip={t('saveNumberTip')}
          icon={Check}
          tone="yes"
          disabled={!ok || busy}
          onPress={() => {
            onSave(number);
          }}
        />
      </View>
      <Text style={s.muted}>{hint}</Text>
    </View>
  );
}

function LimitsForm({ settings }: { settings: AppSettings }) {
  const t = useTranslations('AdminPanels.limits');
  const errorText = useErrorText();
  const update = useUpdateAppSettings();
  const save = (change: AppSettingsChange) => {
    update.mutate(change);
  };
  return (
    <>
      <Card title={t('limitsHeading')} guide="adminLimits">
        {NUMBERS.map(([key, name]) => (
          <NumberRow
            key={key}
            label={t(name)}
            hint={t(`${name}Hint`)}
            value={settings[key satisfies NumberKey]}
            busy={update.isPending}
            onSave={(value) => {
              save({ [key]: value });
            }}
          />
        ))}
      </Card>
      <Card>
        <SwitchRow
          label={t('scheduler')}
          hint={settings.schedulerOffInEnv ? t('offInEnv') : t('schedulerHint')}
          value={settings.schedulerOn && !settings.schedulerOffInEnv}
          disabled={settings.schedulerOffInEnv || update.isPending}
          onChange={(schedulerOn) => {
            save({ schedulerOn });
          }}
        />
        <SwitchRow
          label={t('stillOpen')}
          hint={settings.stillOpenOffInEnv ? t('offInEnv') : t('stillOpenHint')}
          value={settings.stillOpenOn && !settings.stillOpenOffInEnv}
          disabled={settings.stillOpenOffInEnv || update.isPending}
          onChange={(stillOpenOn) => {
            save({ stillOpenOn });
          }}
        />
        <SwitchRow
          label={t('aiScore')}
          hint={t('aiScoreHint')}
          value={settings.aiScoreOn}
          disabled={update.isPending}
          onChange={(aiScoreOn) => {
            save({ aiScoreOn });
          }}
        />
        {update.isSuccess && <Text style={s.muted}>{t('saved')}</Text>}
        <ErrorLine text={update.isError && errorText(update.error)} />
        <Text style={s.muted}>{t('note')}</Text>
      </Card>
    </>
  );
}

/** Admin › Limits: per-user limits and the scheduler and "still open?" switches. */
export function LimitsPanel() {
  const t = useTranslations('AdminPanels.limits');
  const settings = useAppSettings();
  if (!settings.data) return <TabState error={settings.error} loadingLabel={t('loading')} />;
  return <LimitsForm settings={settings.data} />;
}
