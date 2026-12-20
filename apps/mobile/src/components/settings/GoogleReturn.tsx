import { useFinishGoogleConnect } from '@jobsearch/data';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { colors } from '../../lib/theme';
import { useErrorText } from '../../lib/useErrorText';
import { Card, tabStyles as s } from '../job/parts';
import { ErrorLine } from '../me/form';
import { TipButton } from '../ui/TipButton';

/** How the sign-in ended, as a message key. */
export function resultKey(result: string): 'connected' | 'denied' | 'notConnected' | 'error' {
  if (result === 'connected' || result === 'denied') return result;
  return result === 'not-connected' ? 'notConnected' : 'error';
}

/**
 * Google sends the browser back to the app with a code (jobsearchhunter://google?...). This
 * screen hands it to the API once, while you are logged in, then says how it went.
 */
export function GoogleReturn({
  code,
  state,
  error,
}: {
  code?: string | undefined;
  state?: string | undefined;
  error?: string | undefined;
}) {
  const t = useTranslations('Google');
  const errorText = useErrorText();
  const finish = useFinishGoogleConnect();
  const sent = useRef(false);
  const canFinish = !!code && !!state && !error;
  useEffect(() => {
    // Once only: a code can be traded for a token one time.
    if (!canFinish || sent.current) return;
    sent.current = true;
    finish.mutate({ code, state });
  }, [canFinish, code, state, finish]);

  const result = canFinish ? finish.data : 'denied';
  return (
    <ScrollView contentContainerStyle={{ padding: 12, gap: 12 }}>
      <Card title={t('title')}>
        {result ? (
          <Text accessibilityRole="alert" style={s.text}>
            {t(`result.${resultKey(result)}`)}
          </Text>
        ) : finish.isError ? (
          <ErrorLine text={errorText(finish.error)} />
        ) : (
          <View style={s.row}>
            <ActivityIndicator color={colors.black} />
            <Text style={s.muted}>{t('finishing')}</Text>
          </View>
        )}
        <View style={s.row}>
          <TipButton
            label={t('toSettings')}
            tip={t('toSettings')}
            tone="dark"
            onPress={() => {
              router.replace('/settings');
            }}
          />
        </View>
      </Card>
    </ScrollView>
  );
}
