import { Stack, useLocalSearchParams } from 'expo-router';
import { useTranslations } from 'use-intl';
import { GoogleReturn } from '../components/settings/GoogleReturn';

/** Where Google's sign-in comes back to: jobsearchhunter://google?code=...&state=... */
export default function GoogleRoute() {
  const t = useTranslations('Google');
  const { code, state, error } = useLocalSearchParams<{
    code?: string;
    state?: string;
    error?: string;
  }>();
  return (
    <>
      <Stack.Screen options={{ title: t('title') }} />
      <GoogleReturn code={code} state={state} error={error} />
    </>
  );
}
