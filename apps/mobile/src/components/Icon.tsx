import type { LucideIcon } from 'lucide-react-native';
import { colors } from '../lib/theme';

/**
 * The same icon sizes as the website, in points. 14: inside text. 16: buttons and rows.
 * 20: bars and titles. 24: big tap targets.
 */
export const ICON_SIZE = { xs: 14, sm: 16, md: 20, lg: 24 } as const;
export type IconSize = keyof typeof ICON_SIZE;

/** One line width for every icon, as on the website. */
export const ICON_STROKE = 1.75;

/**
 * Every phone icon goes through here, so they match the website: the same Lucide icon, line
 * width and sizes. Lucide draws on a 24 grid, so the line is scaled to stay 1.75 points at any
 * size. The icon is hidden from screen readers: the button around it carries the name.
 */
export function Icon({
  icon: Glyph,
  size = 'sm',
  color = colors.text,
}: {
  icon: LucideIcon;
  size?: IconSize;
  color?: string;
}) {
  const px = ICON_SIZE[size];
  return (
    <Glyph
      size={px}
      color={color}
      strokeWidth={(ICON_STROKE * 24) / px}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
    />
  );
}
