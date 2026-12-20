import { useApplyQueue, useChromeJobs } from '@jobsearch/data';
import { router } from 'expo-router';
import { Zap } from 'lucide-react-native';
import { Pressable, StyleSheet, Text } from 'react-native';
import { useTranslations } from 'use-intl';
import { colors } from '../lib/theme';
import { Icon } from './Icon';
import { Tip } from './ui/Tip';

/** How many things wait in the Quick panel: jobs that need one click, plus the Apply queue. */
export function useQuickCount(): number {
  const oneClick = useChromeJobs().data?.total ?? 0;
  const queue = useApplyQueue().data?.length ?? 0;
  return oneClick + queue;
}

/**
 * The gold lightning button in the black bar, on every tab: opens the Quick panel (One click,
 * Apply queue, Saved searches), like the website's side panel. The badge counts what waits.
 */
export function QuickButton() {
  const t = useTranslations('Quick');
  const count = useQuickCount();
  return (
    <Tip text={t('buttonTip')}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={count > 0 ? t('buttonCount', { count }) : t('button')}
        hitSlop={8}
        style={styles.button}
        onPress={() => {
          router.push('/quick');
        }}
      >
        <Icon icon={Zap} size="md" color={colors.gold} />
        {count > 0 && <Text style={styles.count}>{count > 99 ? '99+' : count}</Text>}
      </Pressable>
    </Tip>
  );
}

const styles = StyleSheet.create({
  button: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8 },
  count: {
    marginLeft: -6,
    marginTop: -12,
    minWidth: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    overflow: 'hidden',
    backgroundColor: colors.gold,
    color: colors.black,
    fontSize: 11,
    fontWeight: '700',
    textAlign: 'center',
  },
});
