import { ExternalLink } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

/**
 * The app's icon sizes in pixels. 14: inside text and chips. 16: buttons and table rows.
 * 20: the header and panel titles. 24: the phone-size tab bar.
 */
export const ICON_SIZE = { xs: 14, sm: 16, md: 20, lg: 24 } as const;
export type IconSize = keyof typeof ICON_SIZE;

/** One line width for every icon, in real pixels, so a small icon looks as strong as a big one. */
export const ICON_STROKE = 1.75;

/**
 * Every icon in the app goes through here, so they all share one look: Lucide line icons, the
 * same line width, one of four sizes, and the colour of the text around them (so a red button
 * gets a red icon). The icon is hidden from screen readers: the button or link around it carries
 * the name, usually with a tooltip.
 */
export function Icon({
  icon: Glyph,
  size = 'sm',
  inline = false,
  filled = false,
  className,
}: {
  icon: LucideIcon;
  size?: IconSize;
  /** Sits inside a line of text: lined up with the letters, with a small gap after it. */
  inline?: boolean;
  /** Filled in with the text colour, for an "on" state such as a saved bookmark. */
  filled?: boolean;
  className?: string | undefined;
}) {
  const classes = ['shrink-0', inline && 'mr-1 inline-block align-[-0.15em]', className]
    .filter(Boolean)
    .join(' ');
  return (
    <Glyph
      size={ICON_SIZE[size]}
      strokeWidth={ICON_STROKE}
      nonScalingStroke
      fill={filled ? 'currentColor' : 'none'}
      aria-hidden="true"
      focusable="false"
      className={classes}
    />
  );
}

/** The small arrow after a link or button that opens another site or a new tab. */
export function OpensElsewhere() {
  return <Icon icon={ExternalLink} size="xs" className="ml-1 inline-block align-[-0.15em]" />;
}
