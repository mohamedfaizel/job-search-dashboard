import { cookies, headers } from 'next/headers';
import type { AbstractIntlMessages } from 'next-intl';
import { getRequestConfig } from 'next-intl/server';
import { isLocale, LOCALE_COOKIE, localeFromHeader, TIME_ZONE } from './config';
import { withGuides } from './messages';

/**
 * next-intl calls this on the server for every request: which language, and its texts.
 * The language comes from the cookie, so the URLs stay the same in every language.
 */
export default getRequestConfig(async () => {
  const saved = (await cookies()).get(LOCALE_COOKIE)?.value;
  const locale = isLocale(saved)
    ? saved
    : localeFromHeader((await headers()).get('accept-language'));
  const messages = (await import(`../../messages/${locale}.json`)) as {
    default: AbstractIntlMessages;
  };
  return { locale, messages: withGuides(messages.default, locale), timeZone: TIME_ZONE };
});
