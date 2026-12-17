// First: plural texts need Intl.PluralRules, which the phone's engine lacks.
import '../lib/intl-polyfill';
import { Stack } from 'expo-router';
import { ShareIntentProvider } from 'expo-share-intent';
import { StatusBar } from 'expo-status-bar';
import { Providers } from '../lib/Providers';
import { colors } from '../lib/theme';

/**
 * Every screen: black bar with gold title, like the website's header. The share provider comes
 * first, so a link shared from another app reaches the Share screen.
 */
export default function RootLayout() {
  return (
    <ShareIntentProvider>
      <Providers>
        <StatusBar style="light" />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: colors.black },
            headerTintColor: colors.gold,
            headerTitleStyle: { fontWeight: '700' },
            contentStyle: { backgroundColor: colors.page },
          }}
        >
          {/* The tabs draw their own black bar. */}
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        </Stack>
      </Providers>
    </ShareIntentProvider>
  );
}
