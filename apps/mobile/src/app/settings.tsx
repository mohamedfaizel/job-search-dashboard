import { Stack } from 'expo-router';
import { useTranslations } from 'use-intl';
import { SettingsScreen } from '../components/settings/SettingsScreen';

/** Me > Settings. */
export default function SettingsScreenRoute() {
  const t = useTranslations('Settings');
  return (
    <>
      <Stack.Screen options={{ title: t('title') }} />
      <SettingsScreen />
    </>
  );
}
