import { Stack } from 'expo-router';
import { useTranslations } from 'use-intl';
import { ResumeScreen } from '../components/resume/ResumeScreen';

/** Me > Resume. */
export default function ResumeScreenRoute() {
  const t = useTranslations('Resume');
  return (
    <>
      <Stack.Screen options={{ title: t('title') }} />
      <ResumeScreen />
    </>
  );
}
