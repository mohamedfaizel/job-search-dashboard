// The plain text only: the package's main entry has React hooks, which a server file can't load.
import { GUIDE_TEXT } from '@jobsearch/data/guide-text';
import type { AbstractIntlMessages } from 'next-intl';
import type { Locale } from './config';

/**
 * The app's texts with the guides' words added as "Guide". The guides' words live once in
 * @jobsearch/data, shared with the phone app; the web's own names for places are in GuidePlace.
 */
export function withGuides(messages: AbstractIntlMessages, locale: Locale): AbstractIntlMessages {
  return { ...messages, Guide: GUIDE_TEXT[locale] as unknown as AbstractIntlMessages };
}
