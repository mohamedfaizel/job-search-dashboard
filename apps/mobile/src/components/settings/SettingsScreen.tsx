import type { AiProvider, Profile } from '@jobsearch/data';
import {
  useJobCleanup,
  useMe,
  useMyApiKeys,
  useMyProfile,
  useSetAiBackup,
  useSetAiProvider,
  useSetAutoNoReply,
  useSetBriefing,
  useSetJobCleanup,
  useSetLocale,
  useSetWeeklyReport,
  useUpdateNotificationSettings,
} from '@jobsearch/data';
import { ScrollView, Text } from 'react-native';
import { useTranslations } from 'use-intl';
import { useErrorText } from '../../lib/useErrorText';
import { ChoiceChips } from '../ChoiceChips';
import { Card, TabState, tabStyles as s } from '../job/parts';
import { ErrorLine, SwitchRow } from '../me/form';
import { GoogleCard } from './GoogleCard';
import { KeysCard } from './KeysCard';

const AIS: readonly AiProvider[] = ['ANTHROPIC', 'OPENAI', 'GEMINI', 'NOVA'];
/** The website's clean-up choices; null is Off (or Never). */
export const CLEANUP_DAYS = [null, 3, 7, 14, 30] as const;
export const SKIPPED_DAYS = [null, 30, 60, 90] as const;
const LANGUAGES = ['en', 'de'] as const;

/** Which AI writes kits and messages. Its key is saved under API keys. */
function AiCard() {
  const t = useTranslations('Settings');
  const tKeys = useTranslations('Keys');
  const errorText = useErrorText();
  const me = useMe();
  const pick = useSetAiProvider();
  const setBackup = useSetAiBackup();
  const keys = useMyApiKeys();
  const main = me.data?.aiProvider ?? 'ANTHROPIC';
  // Any other AI with a saved key can stand in when your AI is out for the day.
  const backups: (AiProvider | null)[] = [
    null,
    ...AIS.filter((ai) => ai !== main && keys.data?.some((key) => key.kind === ai) === true),
  ];
  const backup = me.data?.aiBackup && me.data.aiBackup !== main ? me.data.aiBackup : null;
  return (
    <Card title={t('aiTitle')}>
      <Text style={s.muted}>{t('aiIntro')}</Text>
      <ChoiceChips
        options={AIS}
        value={me.data?.aiProvider ?? 'ANTHROPIC'}
        label={(ai) => tKeys(`names.${ai}`)}
        disabled={pick.isPending}
        onPick={(ai) => {
          pick.mutate(ai);
        }}
      />
      {backups.length > 1 && (
        <>
          <Text style={s.label}>{t('backupTitle')}</Text>
          <Text style={s.muted}>{t('backupHint', { mainAi: tKeys(`names.${main}`) })}</Text>
          <ChoiceChips
            options={backups}
            value={backup}
            label={(ai) => (ai ? tKeys(`names.${ai}`) : t('off'))}
            disabled={setBackup.isPending}
            onPick={(ai) => {
              setBackup.mutate(ai);
            }}
          />
        </>
      )}
      <ErrorLine
        text={(pick.isError || setBackup.isError) && errorText(pick.error ?? setBackup.error)}
      />
    </Card>
  );
}

/** New-match alerts, the morning briefing and the weekly report: bell and phone push. */
function NotifyCard({ profile }: { profile: Profile }) {
  const t = useTranslations('Settings');
  const errorText = useErrorText();
  const notify = useUpdateNotificationSettings();
  const briefing = useSetBriefing();
  const weekly = useSetWeeklyReport();
  const noReply = useSetAutoNoReply();
  const error = notify.error ?? briefing.error ?? weekly.error ?? noReply.error;
  return (
    <Card title={t('notifyTitle')}>
      <SwitchRow
        label={t('matches')}
        hint={t('matchesHint', { fit: profile.matchFitMin })}
        value={profile.notifyNewMatches}
        disabled={notify.isPending}
        onChange={(on) => {
          notify.mutate({ notifyNewMatches: on, matchFitMin: profile.matchFitMin });
        }}
      />
      <SwitchRow
        label={t('briefing')}
        hint={t('briefingHint', { time: profile.briefingAt })}
        value={profile.briefingOn}
        disabled={briefing.isPending}
        onChange={(on) => {
          briefing.mutate({ on, at: profile.briefingAt });
        }}
      />
      <SwitchRow
        label={t('weekly')}
        hint={t('weeklyHint')}
        value={profile.weeklyReport}
        disabled={weekly.isPending}
        onChange={(on) => {
          weekly.mutate(on);
        }}
      />
      <SwitchRow
        label={t('noReply')}
        hint={t('noReplyHint')}
        value={profile.autoNoReply}
        disabled={noReply.isPending}
        onChange={(on) => {
          noReply.mutate(on);
        }}
      />
      <ErrorLine text={error && errorText(error)} />
    </Card>
  );
}

/** Untouched and skipped jobs leave your list by themselves after the days you pick. */
function CleanupCard() {
  const t = useTranslations('Settings');
  const errorText = useErrorText();
  const cleanup = useJobCleanup();
  const save = useSetJobCleanup();
  const data = cleanup.data;
  return (
    <Card title={t('cleanupTitle')}>
      {data ? (
        <>
          <Text style={s.label}>{t('cleanupDays')}</Text>
          <ChoiceChips
            options={CLEANUP_DAYS}
            value={data.days}
            label={(days) => (days === null ? t('off') : t('days', { days }))}
            disabled={save.isPending}
            onPick={(days) => {
              save.mutate({ days, skippedDays: data.skippedDays });
            }}
          />
          <Text style={s.label}>{t('skippedDays')}</Text>
          <ChoiceChips
            options={SKIPPED_DAYS}
            value={data.skippedDays}
            label={(days) => (days === null ? t('never') : t('days', { days }))}
            disabled={save.isPending}
            onPick={(skippedDays) => {
              save.mutate({ days: data.days, skippedDays });
            }}
          />
          {data.days !== null && (
            <Text style={s.muted}>{t('dueTonight', { count: data.dueTonight })}</Text>
          )}
          <ErrorLine text={save.isError && errorText(save.error)} />
        </>
      ) : (
        <TabState error={cleanup.error} loadingLabel={t('loading')} />
      )}
    </Card>
  );
}

/** The app's language, saved on your account so the website and emails use it too. */
function LanguageCard() {
  const t = useTranslations('Settings');
  const me = useMe();
  const setLocale = useSetLocale();
  return (
    <Card title={t('languageTitle')}>
      <ChoiceChips
        options={LANGUAGES}
        value={me.data?.locale === 'de' ? 'de' : 'en'}
        label={(locale) => t(`languages.${locale}`)}
        disabled={setLocale.isPending}
        onPick={(locale) => {
          setLocale.mutate(locale);
        }}
      />
    </Card>
  );
}

/** Me > Settings: keys, AI, Google, alerts, clean-up and language, one card each. */
export function SettingsScreen() {
  const t = useTranslations('Settings');
  const profile = useMyProfile();
  return (
    <ScrollView
      contentContainerStyle={{ padding: 12, gap: 12 }}
      keyboardShouldPersistTaps="handled"
    >
      <KeysCard />
      <AiCard />
      <GoogleCard />
      {profile.data ? (
        <NotifyCard profile={profile.data} />
      ) : (
        <TabState error={profile.error} loadingLabel={t('loading')} />
      )}
      <CleanupCard />
      <LanguageCard />
    </ScrollView>
  );
}
