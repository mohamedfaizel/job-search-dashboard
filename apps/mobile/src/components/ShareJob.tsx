import type { Job } from '@jobsearch/data';
import { useCreateJob, useReadJobPage, useUndoAddJob } from '@jobsearch/data';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { colors } from '../lib/theme';
import { useErrorText } from '../lib/useErrorText';

/** The first web link in what another app shared ("Look at this job: https://…"). */
export function linkIn(url: string | null, text: string | null): string | null {
  if (url) return url;
  return /https?:\/\/\S+/i.exec(text ?? '')?.[0] ?? null;
}

/**
 * A job link shared from another app (Share › Job Search Hunter): the app reads the ad, like
 * Auto-add on the website, and saves it. Undo takes it off again.
 */
export function ShareJob({
  url,
  text,
  onDone,
}: {
  url: string | null;
  text: string | null;
  onDone: () => void;
}) {
  const t = useTranslations('Share');
  const errorText = useErrorText();
  const read = useReadJobPage();
  const create = useCreateJob();
  const undo = useUndoAddJob();
  const [saved, setSaved] = useState<Job | null>(null);
  const [undone, setUndone] = useState(false);
  const link = linkIn(url, text);
  const started = useRef(false);

  useEffect(() => {
    if (!link || started.current) return;
    started.current = true;
    void (async () => {
      const draft = await read.mutateAsync(link).catch(() => null);
      if (!draft) return;
      const job = await create
        .mutateAsync({
          title: draft.title.slice(0, 300),
          companyName: draft.companyName.slice(0, 200),
          url: draft.url,
          ...(draft.city ? { city: draft.city.slice(0, 100) } : {}),
          ...(draft.countryCode ? { countryCode: draft.countryCode } : {}),
          ...(draft.workplace ? { workplace: draft.workplace } : {}),
          ...(draft.description ? { description: draft.description.slice(0, 50_000) } : {}),
        })
        .catch(() => null);
      setSaved(job);
    })();
  }, [link, read, create]);

  const error = read.error ?? create.error ?? undo.error;
  const busy = read.isPending || create.isPending;
  return (
    <View style={styles.card}>
      {!link && <Text style={styles.text}>{t('noLink')}</Text>}
      {link && <Text style={styles.link}>{link}</Text>}
      {busy && (
        <View style={styles.row}>
          <ActivityIndicator color={colors.black} />
          <Text style={styles.text}>{t('reading')}</Text>
        </View>
      )}
      {saved && !undone && (
        <Text accessibilityRole="alert" style={styles.ok}>
          {t('saved', { title: saved.title, company: saved.company.name })}
        </Text>
      )}
      {undone && <Text style={styles.text}>{t('undone')}</Text>}
      {error && (
        <Text accessibilityRole="alert" style={styles.error}>
          {errorText(error)}
        </Text>
      )}
      <View style={styles.row}>
        {saved && !undone && (
          <>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                router.push(`/job/${saved.id}`);
              }}
              style={styles.primary}
            >
              <Text style={styles.primaryText}>{t('open')}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={undo.isPending}
              onPress={() => {
                undo.mutate(saved.id, {
                  onSuccess: () => {
                    setUndone(true);
                  },
                });
              }}
              style={styles.secondary}
            >
              <Text style={styles.secondaryText}>{t('undo')}</Text>
            </Pressable>
          </>
        )}
        {!busy && (
          <Pressable accessibilityRole="button" onPress={onDone} style={styles.secondary}>
            <Text style={styles.secondaryText}>{t('done')}</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    margin: 16,
    padding: 16,
    gap: 12,
    borderRadius: 12,
    backgroundColor: colors.white,
    borderWidth: 2,
    borderColor: colors.gold,
  },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  text: { color: colors.text, fontSize: 15 },
  link: { color: colors.muted, fontSize: 13 },
  ok: { color: colors.green, backgroundColor: colors.greenBg, padding: 10, borderRadius: 8 },
  error: { color: colors.redText, backgroundColor: colors.redBg, padding: 10, borderRadius: 8 },
  primary: {
    backgroundColor: colors.black,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  primaryText: { color: colors.gold, fontWeight: '700' },
  secondary: {
    borderColor: colors.line,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  secondaryText: { color: colors.text, fontWeight: '600' },
});
