import { Stack } from 'expo-router';
import { useTranslations } from 'use-intl';
import { AdminScreen } from '../components/admin/AdminScreen';

/** Me > Admin. */
export default function AdminScreenRoute() {
  const t = useTranslations('Admin');
  return (
    <>
      <Stack.Screen options={{ title: t('title') }} />
      <AdminScreen />
    </>
  );
}
