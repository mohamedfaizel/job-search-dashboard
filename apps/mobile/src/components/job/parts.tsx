import type { GuideId } from '@jobsearch/data';
import * as Clipboard from 'expo-clipboard';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { ActivityIndicator, Share, StyleSheet, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { colors } from '../../lib/theme';
import { useErrorText } from '../../lib/useErrorText';
import { GuideButton } from '../ui/Guide';
import { TipButton } from '../ui/TipButton';

/**
 * A white card with an optional heading, like the other job tabs. `guide` puts a gold ⓘ after
 * the heading that opens the guide's steps and links.
 */
export function Card({
  title,
  guide,
  action,
  children,
}: {
  title?: string;
  guide?: GuideId | undefined;
  /** A button on the right of the title line. */
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <View style={tabStyles.card}>
      {title && (
        <View style={tabStyles.headingRow}>
          <Text accessibilityRole="header" style={[tabStyles.heading, tabStyles.grow]}>
            {title}
          </Text>
          {guide && <GuideButton id={guide} />}
          {action}
        </View>
      )}
      {children}
    </View>
  );
}

/** The spinner while a tab loads, or the error when it could not. */
export function TabState({ error, loadingLabel }: { error: unknown; loadingLabel: string }) {
  const errorText = useErrorText();
  if (error) {
    return (
      <Text accessibilityRole="alert" style={tabStyles.error}>
        {errorText(error)}
      </Text>
    );
  }
  return <ActivityIndicator color={colors.black} accessibilityLabel={loadingLabel} />;
}

/**
 * Copy and Share for one text: copy puts it on the clipboard (with a short "Copied"), share
 * opens the phone's share sheet (WhatsApp, Mail, LinkedIn and so on).
 */
export function CopyShare({ text, title }: { text: string; title: string }) {
  const t = useTranslations('JobTabs');
  const [copied, setCopied] = useState(false);
  return (
    <View style={tabStyles.row}>
      <TipButton
        label={copied ? t('copied') : t('copy')}
        tip={t('copyTip')}
        tone="dark"
        onPress={() => {
          void Clipboard.setStringAsync(text).then(() => {
            setCopied(true);
          });
        }}
      />
      <TipButton
        label={t('share')}
        tip={t('shareTip')}
        onPress={() => {
          void Share.share({ message: text, title });
        }}
      />
    </View>
  );
}

export const tabStyles = StyleSheet.create({
  card: { backgroundColor: colors.white, borderRadius: 12, padding: 16, gap: 8 },
  heading: { fontSize: 16, fontWeight: '700', color: colors.text },
  headingRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  grow: { flex: 1 },
  text: { fontSize: 15, lineHeight: 22, color: colors.text },
  muted: { fontSize: 13, lineHeight: 18, color: colors.muted },
  big: { fontSize: 28, fontWeight: '700', color: colors.text },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  error: { fontSize: 14, color: colors.redText },
  input: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    minHeight: 44,
    fontSize: 15,
    color: colors.text,
    backgroundColor: colors.white,
  },
  label: { fontSize: 13, color: colors.text, fontWeight: '600' },
});
