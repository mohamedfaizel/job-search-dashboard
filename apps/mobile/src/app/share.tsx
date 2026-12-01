import { useMe } from '@jobsearch/data';
import { Redirect, router, Stack } from 'expo-router';
import { useShareIntentContext } from 'expo-share-intent';
import { useTranslations } from 'use-intl';
import { ShareJob } from '../components/ShareJob';

/** Opened from another app's Share menu with a job link. */
export default function ShareScreen() {
  const t = useTranslations('Share');
  const me = useMe();
  const { shareIntent, resetShareIntent } = useShareIntentContext();
  if (me.isPending) return null;
  if (!me.data) return <Redirect href="/login" />;
  return (
    <>
      <Stack.Screen options={{ title: t('title') }} />
      <ShareJob
        url={shareIntent.webUrl ?? null}
        text={shareIntent.text ?? null}
        onDone={() => {
          resetShareIntent();
          router.replace('/');
        }}
      />
    </>
  );
}
