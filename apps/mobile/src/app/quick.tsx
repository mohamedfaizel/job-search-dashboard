import { Stack, useLocalSearchParams } from 'expo-router';
import { useTranslations } from 'use-intl';
import { QUICK_PANELS, QuickPanel } from '../components/quick/QuickPanel';

/** The Quick panel, opened by the gold button in the bar. `?panel=searches` opens that part. */
export default function QuickRoute() {
  const t = useTranslations('Quick');
  const { panel } = useLocalSearchParams<{ panel?: string }>();
  const start = QUICK_PANELS.find((key) => key === panel) ?? 'oneClick';
  return (
    <>
      <Stack.Screen options={{ title: t('title'), presentation: 'modal' }} />
      <QuickPanel start={start} />
    </>
  );
}
