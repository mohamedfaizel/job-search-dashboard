import type { GuideId } from '@jobsearch/data';
import { GuideTip } from './GuideTip';
import { InfoTip } from './InfoTip';

/**
 * The one ⓘ next to a title or a setting. With a guide it opens the guide card, and the short
 * text goes at the top of that card. Without one it opens the short tip. So a place never shows
 * two ⓘ side by side (the no-double-info test checks the whole app for that).
 */
export function HelpInfo({
  label,
  tip,
  guide,
  prefer = 'above',
}: {
  /** The ⓘ button's name for screen readers. */
  label: string;
  tip?: string | undefined;
  guide?: GuideId | undefined;
  prefer?: 'above' | 'below';
}) {
  if (guide) return <GuideTip id={guide} label={label} text={tip} prefer={prefer} />;
  if (tip) return <InfoTip label={label} text={tip} />;
  return null;
}
