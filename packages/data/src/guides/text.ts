import type { ApiKeyKind } from '../api/types';
import type { GuideGroup, GuideId } from './guides';
import type { LinkId } from './links';
import { GUIDE_TEXT_DE } from './text.de';
import { GUIDE_TEXT_EN } from './text.en';

/** One guide's words: s1 to s3 are its numbered steps. */
export interface GuideWords {
  title: string;
  text: string;
  s1?: string;
  s2?: string;
  s3?: string;
}

/** All guide words of one language: the "Guide" texts of the web and the phone. */
export interface GuideText {
  more: string;
  newTab: string;
  /** "Open {place}". */
  go: string;
  all: {
    title: string;
    intro: string;
    search: string;
    none: string;
    open: string;
    openTip: string;
  };
  group: Record<GuideGroup, string>;
  get: Record<ApiKeyKind, string>;
  link: Record<LinkId, string>;
  guides: Record<GuideId, GuideWords>;
}

/** The guides' words in each language. Both apps add them to their texts as "Guide". */
export const GUIDE_TEXT = { en: GUIDE_TEXT_EN, de: GUIDE_TEXT_DE };
