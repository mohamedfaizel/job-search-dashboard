import { Stack } from 'expo-router';
import { useTranslations } from 'use-intl';
import { GuideList } from '../components/GuideList';

/** All guides, opened from the Me tab. */
export default function GuidesScreen() {
  const t = useTranslations('Guide.all');
  return (
    <>
      <Stack.Screen options={{ title: t('title') }} />
      <GuideList />
    </>
  );
}
