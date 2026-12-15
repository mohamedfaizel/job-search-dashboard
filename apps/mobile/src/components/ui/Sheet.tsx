import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { colors } from '../../lib/theme';

/**
 * A sheet that slides up from the bottom, with a heading. Tapping the dark part above it, or the
 * phone's back button, closes it. Menus, Sort and Filters use it.
 */
export function Sheet({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const t = useTranslations('Menu');
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('close')}
        style={styles.backdrop}
        onPress={onClose}
      />
      <View style={styles.sheet} accessibilityViewIsModal>
        <View style={styles.grab} />
        <Text accessibilityRole="header" style={styles.heading}>
          {title}
        </Text>
        <ScrollView keyboardShouldPersistTaps="handled">{children}</ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: {
    maxHeight: '80%',
    backgroundColor: colors.white,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingHorizontal: 16,
    paddingBottom: 24,
  },
  grab: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.line,
    marginVertical: 10,
  },
  heading: { fontSize: 16, fontWeight: '700', color: colors.text, marginBottom: 4 },
});
