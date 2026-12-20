import { Search } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { useTranslations } from 'use-intl';
import { colors } from '../../lib/theme';
import { Icon } from '../Icon';
import { Tip } from '../ui/Tip';
import { FindSheet } from './FindSheet';

/** The search line in My Jobs' black bar. Tapping it opens Find jobs from the bottom. */
export function FindPill() {
  const t = useTranslations('Market');
  const [open, setOpen] = useState(false);
  return (
    <>
      <Tip text={t('pillTip')}>
        <Pressable
          accessibilityRole="search"
          accessibilityLabel={t('sheetTitle')}
          onPress={() => {
            setOpen(true);
          }}
          style={styles.pill}
        >
          <Icon icon={Search} size="sm" color={colors.gold} />
          <Text style={styles.text} numberOfLines={1}>
            {t('pill')}
          </Text>
        </Pressable>
      </Tip>
      <FindSheet
        open={open}
        onClose={() => {
          setOpen(false);
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 36,
    minWidth: 150,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#444444',
    backgroundColor: '#222222',
  },
  text: { color: '#BBBBBB', fontSize: 14 },
});
