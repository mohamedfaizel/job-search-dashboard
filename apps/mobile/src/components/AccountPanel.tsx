import { useAmLastAdmin, useDeleteMyAccount, useDownloadMyData, useMe } from '@jobsearch/data';
import { router } from 'expo-router';
import { Download, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { shareMyData } from '../lib/my-data';
import { colors } from '../lib/theme';
import { useErrorText } from '../lib/useErrorText';
import { TwoStepCard } from './auth/TwoStepCard';
import { Icon } from './Icon';
import { PeopleDataCard } from './people/PeopleDataCard';
import { GuideButton } from './ui/Guide';
import { Tip } from './ui/Tip';

/** Where you land after deleting your account: the login screen, saying it worked. */
export const AFTER_DELETE = '/login?deleted=1';

/** Account, like Settings › Account on the website: your data as a file, or delete the account. */
export function AccountPanel() {
  const t = useTranslations('Account');
  const errorText = useErrorText();
  const download = useDownloadMyData();
  const [shareError, setShareError] = useState(false);
  const lastAdmin = useAmLastAdmin().data === true;
  const [asking, setAsking] = useState(false);

  return (
    <ScrollView contentContainerStyle={styles.page}>
      <View style={styles.card}>
        <View style={styles.iconRow}>
          <Icon icon={Download} size="md" color={colors.text} />
          <Text accessibilityRole="header" style={styles.title}>
            {t('download.title')}
          </Text>
          <GuideButton id="exportData" />
        </View>
        <Text style={styles.text}>{t('download.intro')}</Text>
        <Tip text={t('download.hint')}>
          <Pressable
            accessibilityRole="button"
            disabled={download.isPending}
            onPress={() => {
              setShareError(false);
              download.mutate(undefined, {
                onSuccess: (text) => {
                  shareMyData(text, t('download.title')).catch(() => {
                    setShareError(true);
                  });
                },
              });
            }}
            style={({ pressed }) => [styles.dark, pressed && styles.pressed]}
          >
            <View style={styles.iconRow}>
              {!download.isPending && <Icon icon={Download} size="sm" color={colors.gold} />}
              <Text style={styles.darkText}>
                {download.isPending ? t('download.working') : t('download.button')}
              </Text>
            </View>
          </Pressable>
        </Tip>
        {(download.isError || shareError) && (
          <Text accessibilityRole="alert" style={styles.error}>
            {download.isError ? errorText(download.error) : t('download.shareFailed')}
          </Text>
        )}
      </View>

      <TwoStepCard />

      <PeopleDataCard />

      <View style={[styles.card, styles.danger]}>
        <View style={styles.iconRow}>
          <Icon icon={Trash2} size="md" color={colors.redText} />
          <Text accessibilityRole="header" style={[styles.title, styles.red]}>
            {t('delete.title')}
          </Text>
        </View>
        <Text style={styles.text}>{t('delete.intro')}</Text>
        {asking ? (
          <DeleteMe
            onCancel={() => {
              setAsking(false);
            }}
          />
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: lastAdmin }}
            disabled={lastAdmin}
            onPress={() => {
              setAsking(true);
            }}
            style={({ pressed }) => [
              styles.outline,
              lastAdmin && styles.off,
              pressed && styles.pressed,
            ]}
          >
            <Text style={[styles.outlineText, lastAdmin && styles.muted]}>
              {t('delete.button')}
            </Text>
          </Pressable>
        )}
        {lastAdmin && <Text style={styles.small}>{t('delete.lastAdmin')}</Text>}
      </View>
    </ScrollView>
  );
}

/** Email and password typed again; the red button stays off until both are there. */
function DeleteMe({ onCancel }: { onCancel: () => void }) {
  const t = useTranslations('Account.dialog');
  const errorText = useErrorText();
  const myEmail = useMe().data?.email ?? '';
  const remove = useDeleteMyAccount();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const ready =
    myEmail !== '' &&
    email.trim().toLowerCase() === myEmail.toLowerCase() &&
    password !== '' &&
    !remove.isPending;

  return (
    <View style={styles.ask}>
      <Text style={[styles.text, styles.bold]}>{t('title')}</Text>
      {(['data', 'google', 'pool', 'logout'] as const).map((key) => (
        <Text key={key} style={styles.text}>
          • {t(`what.${key}`)}
        </Text>
      ))}
      <Text style={styles.label}>{t('email')}</Text>
      <TextInput
        accessibilityLabel={t('email')}
        value={email}
        onChangeText={setEmail}
        placeholder={myEmail}
        autoCapitalize="none"
        keyboardType="email-address"
        style={styles.input}
      />
      <Text style={styles.label}>{t('password')}</Text>
      <TextInput
        accessibilityLabel={t('password')}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        style={styles.input}
      />
      {remove.isError && (
        <Text accessibilityRole="alert" style={styles.error}>
          {errorText(remove.error)}
        </Text>
      )}
      <View style={styles.row}>
        <Pressable accessibilityRole="button" onPress={onCancel} style={styles.outline}>
          <Text style={styles.cancelText}>{t('cancel')}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: !ready }}
          disabled={!ready}
          onPress={() => {
            remove.mutate(
              { email, password },
              {
                onSuccess: () => {
                  router.dismissAll();
                  router.replace(AFTER_DELETE);
                },
              },
            );
          }}
          style={({ pressed }) => [
            styles.redButton,
            !ready && styles.off,
            pressed && styles.pressed,
          ]}
        >
          <Text style={styles.redButtonText}>{remove.isPending ? t('deleting') : t('go')}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  iconRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  page: { padding: 16, gap: 16 },
  card: {
    backgroundColor: colors.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 16,
    gap: 10,
  },
  danger: { borderColor: '#FECACA' },
  title: { fontSize: 17, fontWeight: '700', color: colors.text },
  red: { color: colors.redText },
  text: { fontSize: 14, color: colors.text, lineHeight: 20 },
  bold: { fontWeight: '700' },
  small: { fontSize: 13, color: colors.muted },
  muted: { color: colors.muted },
  label: { fontSize: 14, fontWeight: '600', color: colors.text, marginTop: 4 },
  input: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    color: colors.text,
  },
  ask: { gap: 6 },
  row: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 8 },
  dark: {
    backgroundColor: colors.black,
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
  },
  darkText: { color: colors.gold, fontSize: 15, fontWeight: '700' },
  outline: {
    borderWidth: 1,
    borderColor: '#FCA5A5',
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
    alignItems: 'center',
    backgroundColor: colors.white,
  },
  outlineText: { color: colors.redText, fontSize: 15, fontWeight: '600' },
  cancelText: { color: colors.text, fontSize: 15 },
  redButton: {
    backgroundColor: colors.redText,
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  redButtonText: { color: colors.white, fontSize: 15, fontWeight: '700' },
  off: { opacity: 0.5 },
  pressed: { opacity: 0.8 },
  error: { color: colors.redText, fontSize: 14 },
});
