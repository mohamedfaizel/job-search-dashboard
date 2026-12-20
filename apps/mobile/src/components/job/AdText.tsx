import {
  googleTranslateUrl,
  sameLanguage,
  useJobTranslation,
  useTranslateJob,
} from '@jobsearch/data';
import { ExternalLink, Languages, Undo2 } from 'lucide-react-native';
import { useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { useLocale, useTranslations } from 'use-intl';
import { colors } from '../../lib/theme';
import { useErrorText } from '../../lib/useErrorText';
import { TipButton } from '../ui/TipButton';

/**
 * The job ad with "Translate": your AI translates it into the app's language once and the text
 * is saved; without an AI key, a button opens Google Translate. Scores and kits keep using the
 * original ad.
 */
export function AdText({
  jobId,
  description,
  adLanguage,
}: {
  jobId: string;
  description: string;
  adLanguage: string | null;
}) {
  const t = useTranslations('Job');
  const errorText = useErrorText();
  const locale = useLocale();
  const saved = useJobTranslation(jobId, locale, false);
  const translate = useTranslateJob(jobId, locale);
  const [shown, setShown] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const canTranslate = !sameLanguage(adLanguage, locale);
  const language = t(locale === 'de' ? 'langDe' : 'langEn');

  const start = async () => {
    setBusy(true);
    try {
      const old = (await saved.refetch()).data;
      const text = old?.text ?? (await translate.mutateAsync().catch(() => null))?.text;
      if (text) setShown(text);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.wrap}>
      {canTranslate && shown === null && (
        <View style={styles.row}>
          <TipButton
            label={busy ? t('translating') : t('translate')}
            tip={t('translateTip', { language })}
            lead={Languages}
            disabled={busy}
            onPress={() => {
              void start();
            }}
          />
        </View>
      )}
      {shown !== null && (
        <View style={styles.row}>
          <Text style={styles.note}>{t('byAi', { language })}</Text>
          <TipButton
            label={t('original')}
            tip={t('originalTip')}
            lead={Undo2}
            onPress={() => {
              setShown(null);
            }}
          />
        </View>
      )}
      {translate.isError && !busy && shown === null && (
        <View style={styles.row}>
          <Text accessibilityRole="alert" style={styles.error}>
            {errorText(translate.error)}
          </Text>
          <TipButton
            label={t('google')}
            tip={t('googleTip')}
            lead={ExternalLink}
            onPress={() => {
              void Linking.openURL(googleTranslateUrl(description, locale));
            }}
          />
        </View>
      )}
      <Text selectable style={styles.text}>
        {shown ?? description}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  note: { fontSize: 13, fontWeight: '600', color: colors.text },
  error: { fontSize: 14, color: colors.redText, flexShrink: 1 },
  text: { fontSize: 15, lineHeight: 22, color: colors.text },
});
