import type { LucideIcon } from 'lucide-react-native';
import { CalendarDays, MailOpen, PenLine, ShieldCheck } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { colors } from '../../lib/theme';
import { GoogleG } from '../auth/GoogleButton';
import { Icon } from '../Icon';
import { Tip } from '../ui/Tip';

const ROWS: { id: 'read' | 'compose' | 'calendar'; icon: LucideIcon }[] = [
  { id: 'read', icon: MailOpen },
  { id: 'compose', icon: PenLine },
  { id: 'calendar', icon: CalendarDays },
];

/**
 * "How we use your Google account", before Google's own screen, like the website: what each of
 * the three permissions is for, then one "Continue with Google".
 */
export function GoogleExplainer({
  onContinue,
  onCancel,
  busy = false,
}: {
  onContinue: () => void;
  onCancel?: (() => void) | undefined;
  busy?: boolean;
}) {
  const t = useTranslations('Google.explain');
  return (
    <View style={styles.box}>
      <Text accessibilityRole="header" style={styles.title}>
        {t('title')}
      </Text>
      {ROWS.map((row) => (
        <View key={row.id} style={styles.row}>
          <Icon icon={row.icon} color={colors.orange} />
          <View style={{ flex: 1 }}>
            <Text style={styles.rowTitle}>{t(`${row.id}.title`)}</Text>
            <Text style={styles.use}>{t(`${row.id}.use`)}</Text>
          </View>
        </View>
      ))}
      <View style={styles.row}>
        <Icon icon={ShieldCheck} size="sm" color={colors.green} />
        <Text style={[styles.use, { flex: 1 }]}>{t('safe')}</Text>
      </View>
      <View style={styles.buttons}>
        <Tip text={t('continueTip')}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: busy }}
            disabled={busy}
            onPress={onContinue}
            style={({ pressed }) => [styles.google, (pressed || busy) && { opacity: 0.7 }]}
          >
            <GoogleG />
            <Text style={styles.googleText}>{t('continue')}</Text>
          </Pressable>
        </Tip>
        {onCancel && (
          <Pressable accessibilityRole="button" onPress={onCancel} style={styles.cancel}>
            <Text style={styles.cancelText}>{t('notNow')}</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    borderWidth: 1,
    borderColor: '#FCD34D',
    backgroundColor: colors.orangeBg,
    borderRadius: 8,
    padding: 12,
    gap: 8,
  },
  title: { fontSize: 15, fontWeight: '700', color: colors.text },
  row: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  rowTitle: { fontSize: 14, fontWeight: '600', color: colors.text },
  use: { fontSize: 13, color: colors.muted },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 },
  google: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: '#747775',
    borderRadius: 999,
    paddingVertical: 8,
    paddingHorizontal: 14,
    backgroundColor: colors.white,
  },
  googleText: { color: '#1F1F1F', fontSize: 14, fontWeight: '600' },
  cancel: { minHeight: 44, justifyContent: 'center' },
  cancelText: { color: colors.text, fontSize: 14, textDecorationLine: 'underline' },
});
