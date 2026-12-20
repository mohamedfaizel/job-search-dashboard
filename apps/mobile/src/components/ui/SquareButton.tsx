import type { LucideIcon } from 'lucide-react-native';
import { Pressable, StyleSheet, Text } from 'react-native';
import { colors } from '../../lib/theme';
import { Icon } from '../Icon';
import { Tip } from './Tip';

/** A small square icon button with an optional gold count, for Sort, Filters and Share. */
export function SquareButton({
  icon,
  label,
  tip,
  count = 0,
  disabled = false,
  onPress,
}: {
  icon: LucideIcon;
  label: string;
  tip: string;
  count?: number;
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
        onPress={onPress}
        style={({ pressed }) => [styles.square, (pressed || disabled) && styles.pressed]}
      >
        <Icon icon={icon} size="md" color={colors.text} />
        {count > 0 && <Text style={styles.badge}>{count}</Text>}
      </Pressable>
    </Tip>
  );
}

const styles = StyleSheet.create({
  square: {
    width: 44,
    height: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.7 },
  badge: {
    position: 'absolute',
    top: -6,
    right: -6,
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
