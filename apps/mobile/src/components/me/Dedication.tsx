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
        {/* Parents on the left, wife on the right, a gold line with a heart between them. */}
        <View style={styles.halves}>
          <Half to={t('dedicationParents')} why={t('dedicationParentsWhy')} />
          <View style={styles.divider} accessible={false} importantForAccessibility="no">
            <View style={styles.dividerLine} />
            <Heart size={12} color={colors.red} fill={colors.red} />
            <View style={styles.dividerLine} />
          </View>
          <Half to={t('dedicationWife')} why={t('dedicationWifeWhy')} />
        </View>
      </View>
    </View>
  );
}

/** One half of the dedication: who it is for in bold, then why. */
function Half({ to, why }: { to: string; why: string }) {
  return (
    <View style={styles.half}>
      <Text style={styles.to}>{to}</Text>
      <Text style={styles.why}>{why}</Text>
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
    borderTopWidth: 3,
    borderTopColor: colors.gold,
    paddingTop: 10,
  },
  tagRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  tag: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: colors.orange,
  },
  halves: { flexDirection: 'row', alignItems: 'stretch', gap: 8, marginTop: 8 },
  half: { flex: 1, alignItems: 'center' },
  to: {
    fontSize: 16,
    fontWeight: '700',
    fontStyle: 'italic',
    color: colors.text,
    textAlign: 'center',
  },
  why: {
    marginTop: 2,
    fontSize: 14,
    lineHeight: 20,
    fontStyle: 'italic',
    color: colors.text,
    textAlign: 'center',
  },
  divider: { alignItems: 'center', justifyContent: 'center', gap: 4 },
  dividerLine: { width: 2, height: 14, borderRadius: 1, backgroundColor: colors.gold },
});
