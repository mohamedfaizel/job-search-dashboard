import type { LucideIcon } from 'lucide-react-native';
import { Check, ChevronDown } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { colors } from '../../lib/theme';
import { Icon } from '../Icon';
import { Sheet } from './Sheet';
import { Tip } from './Tip';

/** One choice in a menu: its name, an optional icon and an optional count or word after it. */
export interface MenuOption<K extends string> {
  key: K;
  label: string;
  icon?: LucideIcon;
  count?: string | number;
}

/**
 * One full-width button that shows where you are ("People ▾ 7 of 8"). Tapping it opens a sheet
 * from the bottom with every choice. The phone uses this instead of a row of chips that scrolls
 * sideways, so no choice is ever hidden off the screen.
 */
export function MenuPicker<K extends string>({
  title,
  tip,
  value,
  options,
  onChange,
}: {
  /** What the menu picks, e.g. "Job tabs": the sheet's heading and the screen reader name. */
  title: string;
  /** The tooltip: read as the hint, and shown on a long press. */
  tip: string;
  value: K;
  options: readonly MenuOption<K>[];
  onChange: (key: K) => void;
}) {
  const t = useTranslations('Menu');
  const [open, setOpen] = useState(false);
  const [showTip, setShowTip] = useState(false);
  const index = Math.max(
    0,
    options.findIndex((option) => option.key === value),
  );
  const current = options[index];
  return (
    <View>
      <Tip text={tip}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('button', { title, current: current?.label ?? '' })}
          onPress={() => {
            setOpen(true);
          }}
          onLongPress={() => {
            setShowTip(!showTip);
          }}
          style={({ pressed }) => [styles.button, pressed && styles.pressed]}
        >
          {current?.icon && <Icon icon={current.icon} size="sm" color={colors.text} />}
          <Text style={styles.current} numberOfLines={1}>
            {current?.label}
          </Text>
          {current?.count !== undefined && <Text style={styles.count}>{current.count}</Text>}
          <View style={styles.grow} />
          <Text style={styles.of}>{t('of', { n: index + 1, total: options.length })}</Text>
          <Icon icon={ChevronDown} size="sm" color={colors.text} />
        </Pressable>
      </Tip>
      {showTip && <Text style={styles.tip}>{tip}</Text>}
      <Sheet
        open={open}
        title={title}
        onClose={() => {
          setOpen(false);
        }}
      >
        {options.map((option) => {
          const on = option.key === value;
          return (
            <Pressable
              key={option.key}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={option.label}
              onPress={() => {
                setOpen(false);
                onChange(option.key);
              }}
              style={({ pressed }) => [styles.item, pressed && styles.pressed]}
            >
              {option.icon && <Icon icon={option.icon} size="md" color={colors.text} />}
              <Text style={[styles.itemText, on && styles.on]}>{option.label}</Text>
              <View style={styles.grow} />
              {option.count !== undefined && <Text style={styles.of}>{option.count}</Text>}
              {on && <Icon icon={Check} size="sm" color={colors.green} />}
            </Pressable>
          );
        })}
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 46,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: colors.black,
    backgroundColor: colors.white,
  },
  pressed: { opacity: 0.7 },
  current: { flexShrink: 1, fontSize: 15, fontWeight: '700', color: colors.text },
  count: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.black,
    backgroundColor: colors.gold,
    borderRadius: 999,
    overflow: 'hidden',
    paddingHorizontal: 6,
  },
  grow: { flex: 1 },
  of: { fontSize: 13, color: colors.muted },
  tip: {
    marginTop: 4,
    backgroundColor: colors.black,
    color: colors.white,
    fontSize: 12,
    borderRadius: 6,
    padding: 6,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 50,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  itemText: { fontSize: 16, color: colors.text },
  on: { fontWeight: '700' },
});
