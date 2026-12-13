import { Stack } from 'expo-router';
import { useTranslations } from 'use-intl';
import { ProfileScreen } from '../components/me/ProfileScreen';

/** Me > Profile. */
export default function ProfileScreenRoute() {
  const t = useTranslations('Profile');
  return (
    <>
      <Stack.Screen options={{ title: t('title') }} />
      <ProfileScreen />
    </>
  );
}
