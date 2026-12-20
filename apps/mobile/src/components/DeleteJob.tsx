import type { JobDeleteImpact } from '@jobsearch/data';
import { fetchJobDeleteImpact, useDeleteJobs } from '@jobsearch/data';
import { router } from 'expo-router';
import { Check, Trash2, X } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { colors } from '../lib/theme';
import { useErrorText } from '../lib/useErrorText';
import { Icon } from './Icon';
import { Tip } from './ui/Tip';

/**
 * "Delete job" at the bottom of a job. It first asks what goes with it (your status, kits,
 * People links), then X Keep or tick Delete. After a delete you are back on the list.
 */
export function DeleteJob({ jobId }: { jobId: string }) {
  const t = useTranslations('Job');
  const errorText = useErrorText();
  const deleteJobs = useDeleteJobs();
  const [asking, setAsking] = useState(false);
  const [impact, setImpact] = useState<JobDeleteImpact | null>(null);
  const [checkError, setCheckError] = useState<string | null>(null);

  const ask = () => {
    setAsking(true);
    setImpact(null);
    setCheckError(null);
    fetchJobDeleteImpact([jobId]).then(setImpact, (error: unknown) => {
      setCheckError(errorText(error));
    });
  };

  if (!asking) {
    return (
      <Tip text={t('deleteHint')}>
        <Pressable accessibilityRole="button" onPress={ask} style={styles.bin}>
          <View style={styles.iconRow}>
            <Icon icon={Trash2} size="sm" color={colors.redText} />
            <Text style={styles.binText}>{t('deleteJob')}</Text>
          </View>
        </Pressable>
      </Tip>
    );
  }

  const lines = impact
    ? [
        impact.tracked > 0 && t('tracked'),
        impact.kits > 0 && t('kits', { count: impact.kits }),
        impact.contacts > 0 && t('contacts', { count: impact.contacts }),
        impact.messages > 0 && t('messages', { count: impact.messages }),
      ].filter((line): line is string => Boolean(line))
    : [];
  const error = checkError ?? (deleteJobs.isError ? errorText(deleteJobs.error) : null);

  return (
    <View style={styles.box}>
      <Text style={styles.ask}>{t('deleteAsk')}</Text>
      {!impact && !checkError && <Text style={styles.muted}>{t('checking')}</Text>}
      {impact && lines.length === 0 && <Text style={styles.muted}>{t('untouched')}</Text>}
      {lines.length > 0 && <Text style={styles.muted}>{t('alsoDeletes')}</Text>}
      {lines.map((line) => (
        <Text key={line} style={styles.muted}>
          • {line}
        </Text>
      ))}
      {error && (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      )}
      <View style={styles.row}>
        <Tip text={t('keepHint')}>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setAsking(false);
            }}
            style={[styles.choice, styles.keep]}
          >
            <View style={styles.iconRow}>
              <Icon icon={X} size="sm" color={colors.black} />
              <Text style={styles.keepText}>{t('keep')}</Text>
            </View>
          </Pressable>
        </Tip>
        <Tip text={t('confirmHint')}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: !impact || deleteJobs.isPending }}
            disabled={!impact || deleteJobs.isPending}
            onPress={() => {
              deleteJobs.mutate([jobId], {
                onSuccess: () => {
                  router.back();
                },
              });
            }}
            style={[styles.choice, styles.yes, !impact && styles.off]}
          >
            <View style={styles.iconRow}>
              <Icon icon={Check} size="sm" color={colors.white} />
              <Text style={styles.yesText}>{t('confirmDelete')}</Text>
            </View>
          </Pressable>
        </Tip>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  iconRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  bin: {
    minHeight: 44,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  binText: { color: colors.redText, fontSize: 15, fontWeight: '700' },
  box: { backgroundColor: colors.redBg, borderRadius: 12, padding: 16, gap: 6 },
  ask: { fontSize: 16, fontWeight: '700', color: colors.text },
  muted: { fontSize: 14, color: colors.muted },
  error: { fontSize: 14, color: colors.redText },
  row: { flexDirection: 'row', gap: 8, marginTop: 8 },
  choice: {
    flex: 1,
    minHeight: 44,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keep: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line },
  keepText: { color: colors.text, fontSize: 15, fontWeight: '600' },
  yes: { backgroundColor: colors.red },
  yesText: { color: colors.white, fontSize: 15, fontWeight: '700' },
  off: { opacity: 0.5 },
});
