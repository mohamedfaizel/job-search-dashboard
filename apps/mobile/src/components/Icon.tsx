import type { LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import type { StyleProp, TextStyle } from 'react-native';
import { StyleSheet, Text, View } from 'react-native';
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

/**
 * An icon in front of a line of text. A phone can't draw an icon inside <Text>, so the two sit
 * side by side in a row. `after` puts the icon after the text (e.g. "Open page" and an arrow).
 */
export function IconText({
  icon,
  color = colors.text,
  size = 'xs',
  style,
  after = false,
  children,
}: {
  icon: LucideIcon;
  color?: string;
  size?: IconSize;
  style?: StyleProp<TextStyle>;
  after?: boolean;
  children: ReactNode;
}) {
  const glyph = <Icon icon={icon} size={size} color={color} />;
  return (
    <View style={iconTextStyles.row}>
      {!after && glyph}
      <Text style={style}>{children}</Text>
      {after && glyph}
    </View>
  );
}

const iconTextStyles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 1 },
});
