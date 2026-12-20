import { useGoogleLogIn } from '@jobsearch/data';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { colors } from '../../lib/theme';
import { useErrorText } from '../../lib/useErrorText';
import { Card, tabStyles as s } from '../job/parts';
import { LoginForm } from '../LoginForm';
import { ErrorLine } from '../me/form';
import { TipButton } from '../ui/TipButton';

/** True when Google came back from Sign in with Google (not from Connect Google). */
export function isLoginState(state: string | undefined): boolean {
  return !!state && /^(app\.)?login\./.test(state);
}

/**
 * Sign in with Google, back in the app: hands Google's code to the API once. Logged in: the
 * tabs. 2-step login on: its code screen. Otherwise it says what went wrong.
 */
export function GoogleLoginReturn({
  code,
  state,
  error,
}: {
  code?: string | undefined;
  state: string;
  error?: string | undefined;
}) {
  const t = useTranslations('Google');
  const errors = useTranslations('Errors');
  const errorText = useErrorText();
  const logIn = useGoogleLogIn();
  const sent = useRef(false);
  const canFinish = !!code && !error;
  useEffect(() => {
    // Once only: a code can be traded for a token one time.
    if (!canFinish || sent.current) return;
    sent.current = true;
    logIn.mutate(
      { code, state },
      {
        onSuccess: (step) => {
          if (step.next === 'DONE') router.replace('/');
        },
      },
    );
  }, [canFinish, code, state, logIn]);

  if (logIn.data && logIn.data.next !== 'DONE') return <LoginForm startStep={logIn.data} />;
  const failed = !canFinish ? errors('GOOGLE_DENIED') : logIn.isError && errorText(logIn.error);
  return (
    <ScrollView contentContainerStyle={{ padding: 12, gap: 12 }}>
      <Card title={t('title')}>
        {failed ? (
          <ErrorLine text={failed} />
        ) : (
          <View style={s.row}>
            <ActivityIndicator color={colors.black} />
            <Text style={s.muted}>{t('loggingIn')}</Text>
          </View>
        )}
        {failed && (
          <View style={s.row}>
            <TipButton
              label={t('toLogin')}
              tip={t('toLogin')}
              tone="dark"
              onPress={() => {
                router.replace('/login');
              }}
            />
          </View>
        )}
      </Card>
    </ScrollView>
  );
}
