import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import type { Locale } from '@/i18n/config';
import { TIME_ZONE } from '@/i18n/config';
import { withGuides } from '@/i18n/messages';
import { withAiName } from '@/lib/ai-chat';
import deJson from '../../messages/de.json';
import enJson from '../../messages/en.json';

const en = withGuides(enJson, 'en');
const de = withGuides(deJson, 'de');

/**
 * Gives components their texts in a test, as the root layout does in the app. The app frame
 * fills {ai} with the chat's name; here it is Claude unless a test picks another (`ai`). With
 * `ai={null}` the texts keep {ai}, as at the app's root, so a text shown outside the app frame's
 * filler fails the test.
 */
export function Intl({
  locale = 'en',
  ai = 'Claude',
  children,
}: {
  locale?: Locale;
  ai?: string | null;
  children: ReactNode;
}) {
  return (
    <NextIntlClientProvider
      locale={locale}
      messages={
        ai === null ? (locale === 'de' ? de : en) : withAiName(locale === 'de' ? de : en, ai)
      }
      timeZone={TIME_ZONE}
      // A missing text fails the test, instead of only logging an error as the app does.
      onError={(error) => {
        throw error;
      }}
    >
      {children}
    </NextIntlClientProvider>
  );
}
