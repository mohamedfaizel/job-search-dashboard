import {
  useConfirmTwoStep,
  useStartTwoStep,
  useStopTwoStep,
  useTwoStepStatus,
} from '@jobsearch/data';
import * as Clipboard from 'expo-clipboard';
import { Copy, ExternalLink, Share2, ShieldCheck } from 'lucide-react-native';
import { useState } from 'react';
import { Linking, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFormatter, useTranslations } from 'use-intl';
import { colors } from '../../lib/theme';
import { useErrorText } from '../../lib/useErrorText';
import { Icon } from '../Icon';
import { GuideButton } from '../ui/Guide';
import { TipButton } from '../ui/TipButton';
import { CodeBoxes } from './CodeBoxes';

/**
 * Account › 2-step login, like the website. On the phone there is nothing to scan: "Open
 * authenticator app" hands the account to Google or Microsoft Authenticator on this phone, or you
 * copy the key. The first code switches it on and shows 10 backup codes once.
 */
export function TwoStepCard() {
  const t = useTranslations('Account.twoStep');
  const format = useFormatter();
  const errorText = useErrorText();
  const status = useTwoStepStatus();
  const start = useStartTwoStep();
  const confirm = useConfirmTwoStep();
  const stop = useStopTwoStep();
  const [code, setCode] = useState('');
  const [stopping, setStopping] = useState(false);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [copied, setCopied] = useState<'key' | 'codes' | null>(null);
  const setup = start.data;
  const on = status.data?.on ?? false;
  const error = start.error ?? confirm.error ?? stop.error ?? status.error;

  const copy = (text: string, what: 'key' | 'codes') => {
    void Clipboard.setStringAsync(text).then(() => {
      setCopied(what);
    });
  };
  const reset = () => {
    start.reset();
    confirm.reset();
    stop.reset();
    setCode('');
    setStopping(false);
  };

  const summary = () => {
    if (status.isPending) return t('loading');
    if (!on || !status.data) return t('off');
    const since = status.data.since
      ? format.dateTime(new Date(status.data.since), { dateStyle: 'medium' })
      : '';
    return t('on', { date: since, count: status.data.backupLeft });
  };

  return (
    <View style={styles.card}>
      <View style={styles.iconRow}>
        <Icon icon={ShieldCheck} size="md" color={on ? colors.green : colors.text} />
        <Text accessibilityRole="header" style={styles.title}>
          {t('title')}
        </Text>
        <GuideButton id="twoStep" />
      </View>
      <Text style={styles.small}>{t('tip')}</Text>
      <Text style={styles.text}>{summary()}</Text>
      {error && (
        <Text accessibilityRole="alert" style={styles.error}>
          {errorText(error)}
        </Text>
      )}

      {!status.isPending && !setup && !stopping && !codes && (
        <View style={styles.row}>
          <TipButton
            label={on ? t('turnOff') : t('turnOn')}
            tip={on ? t('turnOffTip') : t('turnOnTip')}
            tone={on ? 'outline' : 'dark'}
            disabled={start.isPending}
            onPress={() => {
              if (on) setStopping(true);
              else start.mutate();
            }}
          />
        </View>
      )}

      {setup && !codes && (
        <View style={styles.box}>
          <Text style={styles.text}>{t('scan')}</Text>
          <View style={styles.row}>
            <TipButton
              label={t('openApp')}
              tip={t('openAppTip')}
              lead={ExternalLink}
              tone="dark"
              onPress={() => {
                void Linking.openURL(setup.link);
              }}
            />
          </View>
          <Text style={styles.small}>{t('key')}</Text>
          <Text selectable style={styles.key}>
            {setup.secret}
          </Text>
          <View style={styles.row}>
            <TipButton
              label={copied === 'key' ? t('copied') : t('copyKey')}
              tip={t('copyKey')}
              lead={Copy}
              onPress={() => {
                copy(setup.secret, 'key');
              }}
            />
          </View>
          <Text style={styles.text}>{t('enterCode')}</Text>
          <CodeBoxes
            value={code}
            label={t('code')}
            invalid={confirm.isError}
            disabled={confirm.isPending}
            onChange={setCode}
          />
          <View style={styles.row}>
            <TipButton label={t('cancel')} tip={t('cancel')} onPress={reset} />
            <TipButton
              label={t('confirm')}
              tip={t('confirm')}
              tone="dark"
              disabled={code.length < 6 || confirm.isPending}
              onPress={() => {
                confirm.mutate(code, {
                  onSuccess: (list) => {
                    setCodes(list);
                    setCode('');
                  },
                });
              }}
            />
          </View>
        </View>
      )}

      {codes && (
        <View style={[styles.box, styles.green]}>
          <Text style={styles.bold}>{t('backupTitle')}</Text>
          <Text style={styles.small}>{t('backupIntro')}</Text>
          <Text selectable style={styles.codes}>
            {codes.join('\n')}
          </Text>
          <View style={styles.row}>
            <TipButton
              label={copied === 'codes' ? t('copied') : t('copyCodes')}
              tip={t('copyCodes')}
              lead={Copy}
              onPress={() => {
                copy(codes.join('\n'), 'codes');
              }}
            />
            <TipButton
              label={t('shareCodes')}
              tip={t('shareTip')}
              lead={Share2}
              onPress={() => {
                void Share.share({ message: codes.join('\n') });
              }}
            />
            <TipButton
              label={t('done')}
              tip={t('done')}
              tone="dark"
              onPress={() => {
                setCodes(null);
                setCopied(null);
                reset();
              }}
            />
          </View>
        </View>
      )}

      {stopping && (
        <View style={styles.box}>
          <Text style={styles.text}>{t('offIntro')}</Text>
          <TextInput
            accessibilityLabel={t('code')}
            value={code}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={12}
            onChangeText={(text) => {
              setCode(text.trim());
            }}
            style={styles.input}
          />
          <View style={styles.row}>
            <TipButton label={t('cancel')} tip={t('cancel')} onPress={reset} />
            <TipButton
              label={t('turnOff')}
              tip={t('turnOffTip')}
              tone="no"
              disabled={code.length < 6 || stop.isPending}
              onPress={() => {
                stop.mutate(code, { onSuccess: reset });
              }}
            />
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 16,
    gap: 10,
  },
  iconRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: 17, fontWeight: '700', color: colors.text },
  text: { fontSize: 14, color: colors.text, lineHeight: 20 },
  small: { fontSize: 13, color: colors.muted },
  bold: { fontSize: 15, fontWeight: '700', color: colors.text },
  error: { color: colors.redText, fontSize: 14 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  box: {
    borderWidth: 1,
    borderColor: '#FCD34D',
    backgroundColor: colors.orangeBg,
    borderRadius: 8,
    padding: 12,
    gap: 8,
  },
  green: { borderColor: '#6EE7B7', backgroundColor: colors.greenBg },
  key: { fontFamily: 'monospace', fontSize: 15, color: colors.text },
  codes: { fontFamily: 'monospace', fontSize: 15, lineHeight: 22, color: colors.text },
  input: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    color: colors.text,
    backgroundColor: colors.white,
  },
});
