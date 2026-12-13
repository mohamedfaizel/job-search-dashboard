import { Stack } from 'expo-router';
import { useTranslations } from 'use-intl';
import { AccountPanel } from '../components/AccountPanel';

/** Account, opened from the Me tab. */
export default function AccountScreen() {
  const t = useTranslations('Account');
  return (
    <>
      <Stack.Screen options={{ title: t('title') }} />
      <AccountPanel />
    </>
  );
}
