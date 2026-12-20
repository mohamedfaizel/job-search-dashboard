import type { AuthStep, User } from '@jobsearch/data';
import { useConfirmCode, useResendCode } from '@jobsearch/data';
import { CircleCheck, KeyRound, MailCheck } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { colors } from '../../lib/theme';
import { useErrorText } from '../../lib/useErrorText';
import { Icon } from '../Icon';
import { Tip } from '../ui/Tip';
import { CodeBoxes } from './CodeBoxes';

/** "0:45" */
export const clock = (seconds: number) =>
  `${String(Math.floor(seconds / 60))}:${String(seconds % 60).padStart(2, '0')}`;

/**
 * The code screen after Log in, Sign up or Google, like the website: the emailed code or the
 * 2-step code (with "Use a backup code"). Calls `onDone` once you are logged in.
 */
export function CodeStep({
  step,
  onDone,
  onBack,
}: {
  step: AuthStep;
  onDone: (user: User) => void;
  onBack: () => void;
}) {
  const t = useTranslations('Auth.code');
  const errorText = useErrorText();
  const confirm = useConfirmCode();
  const resend = useResendCode();
  const [current, setCurrent] = useState(step);
  const [code, setCode] = useState('');
  const [backup, setBackup] = useState(false);
  const [wait, setWait] = useState(step.resendIn ?? 0);
  const email = current.next === 'EMAIL_CODE';

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => {
      setWait((left) => left - 1);
    }, 1000);
    return () => {
      clearTimeout(timer);
    };
  }, [wait]);

  const send = (value: string) => {
    if (!current.ticket || value.length < 6) return;
    confirm.mutate(
      { step: current.next, ticket: current.ticket, code: value },
      {
        onSuccess: (next) => {
          if (next.next === 'DONE' && next.user) onDone(next.user);
          else {
            // A proven email can still need the 2-step code.
            setCurrent(next);
            setCode('');
            setBackup(false);
          }
        },
      },
    );
  };
  const done = confirm.isSuccess && confirm.data.next === 'DONE';

  return (
    <View style={styles.wrap}>
      <View style={styles.center}>
        <Icon icon={email ? MailCheck : KeyRound} size="lg" color={colors.orange} />
      </View>
      <Text accessibilityRole="header" style={styles.title}>
        {email ? t('emailTitle') : t('appTitle')}
      </Text>
      <Text style={styles.intro}>
        {email ? t('emailIntro', { email: current.sentTo ?? '' }) : t('appIntro')}
      </Text>
      {confirm.isError && (
        <Text accessibilityRole="alert" style={styles.error}>
          {errorText(confirm.error)}
        </Text>
      )}
      {backup ? (
        <TextInput
          accessibilityLabel={t('backupLabel')}
          placeholder="k7m2-q9xd"
          value={code}
          autoCapitalize="none"
          autoCorrect={false}
          onChangeText={(text) => {
            setCode(text.trim());
          }}
          style={styles.input}
        />
      ) : (
        <CodeBoxes
          value={code}
          label={t('boxes')}
          invalid={confirm.isError}
          disabled={confirm.isPending || done}
          onChange={(next) => {
            setCode(next);
            // All six typed or pasted: check at once.
            if (/^\d{6}$/.test(next)) send(next);
          }}
        />
      )}
      {done ? (
        <View accessibilityRole="text" style={styles.okRow}>
          <Icon icon={CircleCheck} color={colors.green} />
          <Text style={styles.ok}>{t('ok')}</Text>
        </View>
      ) : (
        <Tip text={t('confirmTip')}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: confirm.isPending || code.length < 6 }}
            disabled={confirm.isPending || code.length < 6}
            onPress={() => {
              send(code);
            }}
            style={[styles.button, (confirm.isPending || code.length < 6) && styles.off]}
          >
            <Text style={styles.buttonText}>
              {confirm.isPending ? t('checking') : t('confirm')}
            </Text>
          </Pressable>
        </Tip>
      )}
      <View style={styles.links}>
        {email ? (
          <>
            {wait > 0 ? (
              <Text style={styles.muted}>{t('sendAgainIn', { time: clock(wait) })}</Text>
            ) : (
              <Tip text={t('sendAgainTip')}>
                <Pressable
                  accessibilityRole="button"
                  disabled={resend.isPending}
                  onPress={() => {
                    if (!current.ticket) return;
                    resend.mutate(current.ticket, {
                      onSuccess: (next) => {
                        setCurrent(next);
                        setWait(next.resendIn ?? 45);
                      },
                    });
                  }}
                  style={styles.link}
                >
                  <Text style={styles.linkText}>{t('sendAgain')}</Text>
                </Pressable>
              </Tip>
            )}
            <Pressable accessibilityRole="button" onPress={onBack} style={styles.link}>
              <Text style={styles.linkText}>
                {t('wrongEmail')} {t('changeIt')}
              </Text>
            </Pressable>
          </>
        ) : (
          <>
            <Tip text={t('backupTip')}>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setBackup(!backup);
                  setCode('');
                }}
                style={styles.link}
              >
                <Text style={styles.linkText}>{backup ? t('useApp') : t('useBackup')}</Text>
              </Pressable>
            </Tip>
            <Pressable accessibilityRole="button" onPress={onBack} style={styles.link}>
              <Text style={styles.linkText}>{t('back')}</Text>
            </Pressable>
          </>
        )}
      </View>
      {resend.isError && (
        <Text accessibilityRole="alert" style={styles.error}>
          {errorText(resend.error)}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  center: { alignItems: 'center' },
  title: { fontSize: 20, fontWeight: '700', color: colors.text, textAlign: 'center' },
  intro: { fontSize: 14, color: colors.muted, textAlign: 'center' },
  error: { color: colors.redText, fontSize: 14, textAlign: 'center' },
  input: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    color: colors.text,
    marginVertical: 8,
  },
  okRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6 },
  ok: { color: colors.green, fontSize: 15, fontWeight: '600' },
  button: {
    backgroundColor: colors.gold,
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 6,
  },
  off: { opacity: 0.5 },
  buttonText: { color: colors.black, fontSize: 16, fontWeight: '700' },
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 12 },
  link: { minHeight: 44, justifyContent: 'center' },
  linkText: { color: colors.text, fontSize: 14, textDecorationLine: 'underline' },
  muted: { color: colors.muted, fontSize: 14, alignSelf: 'center' },
});
