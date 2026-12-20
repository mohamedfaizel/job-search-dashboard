import { router } from 'expo-router';
import { CircleHelp } from 'lucide-react-native';
import { Pressable, StyleSheet } from 'react-native';
import { useTranslations } from 'use-intl';
import { colors } from '../lib/theme';
import { Icon } from './Icon';
import { Tip } from './ui/Tip';

/**
 * The ? in the black bar, next to the bell: opens Queries and suggestions, where you write to the
 * maker and read the answers. It took the place of the line under the lists.
 */
export function HelpButton() {
  const t = useTranslations('Maker');
  return (
    <Tip text={t('help')}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('help')}
        hitSlop={8}
        style={({ pressed }) => [styles.button, pressed && styles.pressed]}
        onPress={() => {
          router.push('/messages');
        }}
      >
        <Icon icon={CircleHelp} size="md" color={colors.gold} />
      </Pressable>
    </Tip>
  );
}

const styles = StyleSheet.create({
  button: {
    width: 26,
    height: 26,
    marginHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.6 },
});
