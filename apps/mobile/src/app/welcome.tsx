import { useMe } from '@jobsearch/data';
import { Redirect, Stack } from 'expo-router';
import { useTranslations } from 'use-intl';
import { WelcomeScreen } from '../components/welcome/WelcomeScreen';

/** The Welcome steps after sign-up (or the first login). Logged out goes to the login. */
export default function WelcomeRoute() {
  const t = useTranslations('Welcome');
  const me = useMe();
  if (me.isFetched && !me.data) return <Redirect href="/login" />;
  return (
    <>
      <Stack.Screen options={{ title: t('screenTitle') }} />
      <WelcomeScreen />
    </>
  );
}
