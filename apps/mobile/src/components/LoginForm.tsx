import type { AuthStep } from '@jobsearch/data';
import { useLogIn, useSignUp, useSignupState } from '@jobsearch/data';
import { router } from 'expo-router';
import { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocale, useTranslations } from 'use-intl';
import logo from '../../assets/icon.png';
import { colors } from '../lib/theme';
import { isNetworkError, useErrorText } from '../lib/useErrorText';
import { CodeStep } from './auth/CodeStep';
import { GoogleButton } from './auth/GoogleButton';
import { Tip } from './ui/Tip';

/** Why sign-up can't make an account now, as a message key; null when it can. */
function blockedNote(state: string | undefined) {
  if (state === 'CLOSED') return 'signupClosed' as const;
  if (state === 'NEEDS_INVITE' || state === 'INVITE_INVALID') return 'needsInvite' as const;
  return null;
}

/**
 * Email and password, the same account as on the website. "Create an account" switches to
 * sign-up (name, email, password); a new account goes on to the Welcome steps.
 */
export function LoginForm({
  deleted = false,
  startStep = null,
}: {
  deleted?: boolean;
  /** The 2-step code screen, when Sign in with Google needs it. */
  startStep?: AuthStep | null;
}) {
  const t = useTranslations('Auth');
  const tApp = useTranslations('App');
  const locale = useLocale();
  const errorText = useErrorText();
  const logIn = useLogIn();
  const signUp = useSignUp();
  const [signingUp, setSigningUp] = useState(false);
  const signupState = useSignupState(null, signingUp);
  const blocked = signingUp ? blockedNote(signupState.data) : null;
  const active = signingUp ? signUp : logIn;
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  // The email code or 2-step code screen, when the API asks for one.
  const [step, setStep] = useState<AuthStep | null>(startStep);
  const offline = active.isError && isNetworkError(active.error);
  const ready =
    email.trim() !== '' &&
    password !== '' &&
    (!signingUp || (name.trim() !== '' && !blocked)) &&
    !active.isPending;

  // A new account goes to the Welcome steps; the tabs send a not-onboarded account there too.
  const home = () => {
    router.replace(signingUp ? '/welcome' : '/');
  };
  const onSuccess = (reply: AuthStep) => {
    if (reply.next === 'DONE') home();
    else setStep(reply);
  };

  const submit = () => {
    if (!ready) return;
    if (signingUp) {
      signUp.mutate({ name: name.trim(), email: email.trim(), password, locale }, { onSuccess });
      return;
    }
    logIn.mutate({ email: email.trim(), password }, { onSuccess });
  };

  const buttonLabel = () => {
    if (active.isPending) return signingUp ? t('signingUp') : t('loggingIn');
    if (offline) return t('tryAgain');
    return signingUp ? t('signUp') : t('logIn');
  };

  return (
    <SafeAreaView style={styles.page}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.card}>
          <Image source={logo} style={styles.logo} accessibilityIgnoresInvertColors />
          <Text accessibilityRole="header" style={styles.heading}>
            {t(signingUp ? 'signUpHeading' : 'heading', { app: tApp('name') })}
          </Text>
          {step ? (
            <CodeStep
              step={step}
              onDone={home}
              onBack={() => {
                setStep(null);
              }}
            />
          ) : (
            <>
              <Text style={styles.intro}>{t('intro')}</Text>
              <GoogleButton signUp={signingUp} />
              <View style={styles.orRow}>
                <View style={styles.orLine} />
                <Text style={styles.orText}>{t('orEmail')}</Text>
                <View style={styles.orLine} />
              </View>
              {deleted && (
                <Text accessibilityRole="alert" style={styles.deleted}>
                  {t('deleted')}
                </Text>
              )}

              {signingUp && (
                <>
                  <Text style={styles.label}>{t('name')}</Text>
                  <TextInput
                    accessibilityLabel={t('name')}
                    value={name}
                    onChangeText={setName}
                    autoComplete="name"
                    textContentType="name"
                    style={styles.input}
                  />
                </>
              )}
              <Text style={styles.label}>{t('email')}</Text>
              <TextInput
                accessibilityLabel={t('email')}
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                autoComplete="email"
                keyboardType="email-address"
                textContentType="username"
                style={styles.input}
              />
              <Text style={styles.label}>{t('password')}</Text>
              <TextInput
                accessibilityLabel={t('password')}
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                autoComplete={signingUp ? 'new-password' : 'password'}
                textContentType={signingUp ? 'newPassword' : 'password'}
                onSubmitEditing={submit}
                style={styles.input}
              />

              {offline && (
                <View accessible accessibilityRole="alert" style={styles.offline}>
                  <Text style={styles.offlineTitle}>{t('offlineTitle')}</Text>
                  <Text style={styles.offlineBody}>{t('offlineBody')}</Text>
                </View>
              )}
              {active.isError && !offline && (
                <Text accessibilityRole="alert" style={styles.error}>
                  {errorText(active.error)}
                </Text>
              )}
              {blocked && (
                <Text accessibilityRole="alert" style={styles.error}>
                  {t(blocked)}
                </Text>
              )}

              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: !ready }}
                disabled={!ready}
                onPress={submit}
                style={({ pressed }) => [
                  styles.button,
                  !ready && styles.buttonOff,
                  pressed && styles.buttonPressed,
                ]}
              >
                <Text style={styles.buttonText}>{buttonLabel()}</Text>
              </Pressable>
              <Tip text={signingUp ? t('toLogInTip') : t('toSignUpTip')}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setSigningUp(!signingUp);
                  }}
                  style={styles.switch}
                >
                  <Text style={styles.switchText}>{signingUp ? t('toLogIn') : t('toSignUp')}</Text>
                </Pressable>
              </Tip>
            </>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.black },
  scroll: { flexGrow: 1, justifyContent: 'center', padding: 16 },
  orRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginVertical: 6 },
  orLine: { flex: 1, height: 1, backgroundColor: colors.line },
  orText: { color: colors.muted, fontSize: 12 },
  card: { backgroundColor: colors.white, borderRadius: 12, padding: 20, gap: 6 },
  logo: { width: 56, height: 56, borderRadius: 12, alignSelf: 'center', marginBottom: 8 },
  heading: { fontSize: 22, fontWeight: '700', color: colors.text, textAlign: 'center' },
  intro: { fontSize: 14, color: colors.muted, textAlign: 'center', marginBottom: 12 },
  label: { fontSize: 14, fontWeight: '600', color: colors.text, marginTop: 6 },
  input: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    color: colors.text,
  },
  offline: {
    backgroundColor: '#fef2f2',
    borderColor: '#fecaca',
    borderWidth: 1,
    borderRadius: 8,
    padding: 12,
    marginTop: 8,
    gap: 2,
  },
  offlineTitle: { color: colors.redText, fontSize: 14, fontWeight: '700' },
  offlineBody: { color: colors.redText, fontSize: 14 },
  error: { color: colors.redText, fontSize: 14, marginTop: 8 },
  deleted: {
    color: colors.green,
    backgroundColor: colors.greenBg,
    borderRadius: 8,
    padding: 10,
    fontSize: 14,
    fontWeight: '600',
  },
  button: {
    backgroundColor: colors.gold,
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 14,
  },
  buttonOff: { opacity: 0.5 },
  buttonPressed: { opacity: 0.8 },
  buttonText: { color: colors.black, fontSize: 16, fontWeight: '700' },
  switch: { minHeight: 44, justifyContent: 'center', alignItems: 'center', marginTop: 4 },
  switchText: { color: colors.text, fontSize: 14, textDecorationLine: 'underline' },
});
