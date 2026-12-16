import { Heart } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { colors } from '../../lib/theme';

/**
 * The maker's Bismillah and dedication, the same words as on the website's About us page. The
 * Bismillah is one calligraphy sign (U+FDFD); Android and iOS draw it with their own Arabic font,
 * so the app needs no extra font. Screen readers skip the sign and read its meaning under it.
 */
export function Dedication() {
  const t = useTranslations('Me');
  return (
    <View style={styles.card}>
      <Text style={styles.bismillah} accessible={false} importantForAccessibility="no">
        {'﷽'}
      </Text>
      <Text style={styles.meaning}>{t('bismillahMeaning')}</Text>
      <View style={styles.goldLine} />
      <View style={styles.quote}>
        <View style={styles.tagRow}>
          <Heart size={12} color={colors.red} fill={colors.red} />
          <Text style={styles.tag}>{t('dedicatedTo')}</Text>
        </View>
        <Text style={styles.text}>{t('dedication')}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.white,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 14,
    alignItems: 'center',
  },
  bismillah: { fontSize: 26, lineHeight: 52, color: colors.text, textAlign: 'center' },
  meaning: { fontSize: 12, fontStyle: 'italic', color: colors.orange, textAlign: 'center' },
  goldLine: { width: 96, height: 3, borderRadius: 2, backgroundColor: colors.gold, marginTop: 10 },
  quote: {
    alignSelf: 'stretch',
    marginTop: 14,
    borderLeftWidth: 4,
    borderLeftColor: colors.gold,
    paddingLeft: 12,
  },
  tagRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tag: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: colors.orange,
  },
  text: { marginTop: 4, fontSize: 16, lineHeight: 23, fontStyle: 'italic', color: colors.text },
});
