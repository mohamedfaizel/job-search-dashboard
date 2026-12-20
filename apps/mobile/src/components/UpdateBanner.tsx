import { isNewerVersion, usePhoneApp } from '@jobsearch/data';
import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import { Download, RotateCw } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { Linking, Platform, StyleSheet, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { colors } from '../lib/theme';
import { TipButton } from './ui/TipButton';

/**
 * The version of the installed app itself. With runtimeVersion "appVersion", an update from
 * Expo never changes it: only a fresh install does.
 */
function installedVersion(): string | null {
  return Updates.runtimeVersion ?? Constants.expoConfig?.version ?? null;
}

/**
 * Keeps the phone app new, on top of My Jobs:
 * - a small fix (screens, texts) arrives by itself from Expo; once it is downloaded, "Restart now"
 *   uses it (or it starts with the next launch),
 * - a change to the phone's own parts needs a new install file: the server says its version, and
 *   an older app offers "Download APK".
 */
export function UpdateBanner() {
  // The web preview has no app to update.
  return Platform.OS === 'web' ? null : <Banners />;
}

function Banners() {
  const t = useTranslations('Update');
  const { isUpdatePending } = Updates.useUpdates();
  const phoneApp = usePhoneApp().data;
  const [later, setLater] = useState(false);
  if (later) return null;

  const latest = phoneApp?.latestVersion ?? null;
  if (phoneApp?.downloadUrl && isNewerVersion(latest, installedVersion())) {
    const url = phoneApp.downloadUrl;
    return (
      <Card title={t('apkTitle', { version: latest ?? '' })} text={t('apkText')}>
        <TipButton
          label={t('download')}
          tip={t('downloadTip')}
          tone="gold"
          lead={Download}
          onPress={() => {
            void Linking.openURL(url);
          }}
        />
        <TipButton
          label={t('later')}
          tip={t('laterTip')}
          onPress={() => {
            setLater(true);
          }}
        />
      </Card>
    );
  }
  if (isUpdatePending) {
    return (
      <Card title={t('readyTitle')} text={t('readyText')}>
        <TipButton
          label={t('restart')}
          tip={t('restartTip')}
          tone="gold"
          lead={RotateCw}
          onPress={() => {
            void Updates.reloadAsync();
          }}
        />
        <TipButton
          label={t('later')}
          tip={t('laterTip')}
          onPress={() => {
            setLater(true);
          }}
        />
      </Card>
    );
  }
  return null;
}

function Card({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <View accessibilityRole="summary" style={styles.card}>
      <Text accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      <Text style={styles.text}>{text}</Text>
      <View style={styles.buttons}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    margin: 12,
    marginBottom: 0,
    padding: 12,
    gap: 6,
    borderRadius: 12,
    backgroundColor: colors.white,
    borderLeftWidth: 4,
    borderLeftColor: colors.gold,
  },
  title: { fontSize: 15, fontWeight: '700', color: colors.text },
  text: { fontSize: 14, color: colors.muted },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
});
