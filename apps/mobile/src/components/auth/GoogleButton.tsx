import { googleLogInUrl } from '@jobsearch/data';
import { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useTranslations } from 'use-intl';
import { useErrorText } from '../../lib/useErrorText';
import { Tip } from '../ui/Tip';

/** Google's own coloured "G", as its sign-in rules ask. */
export function GoogleG({ size = 18 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48" accessibilityElementsHidden>
      <Path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <Path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <Path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <Path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </Svg>
  );
}

/**
 * "Sign in with Google": opens Google in the browser. Google sends you back to this app
 * (jobsearchhunter://google), where the Google screen logs you in.
 */
export function GoogleButton({ signUp = false }: { signUp?: boolean }) {
  const t = useTranslations('Auth.google');
  const errorText = useErrorText();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  return (
    <>
      <Tip text={t('tip')}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: busy }}
          disabled={busy}
          onPress={() => {
            setBusy(true);
            setError(null);
            googleLogInUrl(true)
              .then((url) => {
                if (url) void Linking.openURL(url);
              })
              .catch(setError)
              .finally(() => {
                setBusy(false);
              });
          }}
          style={({ pressed }) => [styles.button, (pressed || busy) && styles.pressed]}
        >
          <GoogleG />
          <Text style={styles.text}>{signUp ? t('signUp') : t('logIn')}</Text>
        </Pressable>
      </Tip>
      {error !== null && (
        <Text accessibilityRole="alert" style={styles.error}>
          {errorText(error)}
        </Text>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: '#747775',
    borderRadius: 999,
    paddingVertical: 11,
    backgroundColor: '#FFFFFF',
    marginTop: 4,
  },
  pressed: { opacity: 0.7 },
  text: { color: '#1F1F1F', fontSize: 15, fontWeight: '600' },
  error: { color: '#B91C1C', fontSize: 14, marginTop: 6 },
});
