import { useJob } from '@jobsearch/data';
import { router } from 'expo-router';
import type { LucideIcon } from 'lucide-react-native';
import { Bookmark, BookmarkCheck, EyeOff } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { bookmarkState, useJobActions } from '../lib/jobActions';
import { colors } from '../lib/theme';
import { Icon } from './Icon';
import { Tip } from './ui/Tip';

function BarIcon({
  icon,
  label,
  tip,
  disabled = false,
  onPress,
}: {
  icon: LucideIcon;
  label: string;
  tip: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Tip text={tip}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled }}
        disabled={disabled}
        hitSlop={8}
        onPress={onPress}
        style={({ pressed }) => [styles.button, (pressed || disabled) && styles.dim]}
      >
        <Icon icon={icon} size="md" color={colors.gold} />
      </Pressable>
    </Tip>
  );
}

/**
 * Bookmark and Hide in the job's black bar, like the website's row buttons. Hiding takes you
 * back to the list, since the job leaves it.
 */
export function JobHeaderActions({ id }: { id: string }) {
  const t = useTranslations('Row');
  const job = useJob(id).data;
  const actions = useJobActions();
  if (!job) return null;
  const { saved, tracked } = bookmarkState(job);
  return (
    <View style={styles.bar}>
      <BarIcon
        icon={saved || tracked ? BookmarkCheck : Bookmark}
        label={t(saved ? 'unbookmark' : 'bookmark')}
        tip={tracked ? t('trackedTip') : t(saved ? 'unbookmarkTip' : 'bookmarkTip')}
        disabled={tracked || actions.busy}
        onPress={() => {
          actions.toggleBookmark(job);
        }}
      />
      <BarIcon
        icon={EyeOff}
        label={t('hide')}
        tip={t('hideTip')}
        disabled={actions.busy}
        onPress={() => {
          actions.setHidden(job, true);
          router.back();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center' },
  button: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  dim: { opacity: 0.5 },
});
