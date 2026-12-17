import type { GuideId } from '@jobsearch/data';
import type { LucideIcon } from 'lucide-react-native';
import { Check, X } from 'lucide-react-native';
import type { ComponentRef, ReactNode } from 'react';
import { useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { colors } from '../../lib/theme';
import { Icon } from '../Icon';
import { GuideSheet } from '../ui/Guide';

type Tone = 'dark' | 'gold' | 'outline' | 'danger' | 'yes' | 'no';

/** Space kept between a tooltip and the screen's edge. */
const EDGE = 8;

/**
 * Where a tooltip starts, measured from its button's left side: centred under the button, then
 * moved in so all of it stays on the screen (it never pushes the row wider).
 */
export function tipOffset(buttonX: number, buttonWidth: number, tipWidth: number, screen: number) {
  const centred = buttonX + buttonWidth / 2 - tipWidth / 2;
  const left = Math.max(EDGE, Math.min(centred, screen - tipWidth - EDGE));
  return left - buttonX;
}

/** Room a short tip needs under its button before it goes above instead. */
const TIP_ROOM = 72;
const GAP = 6;

/** Where a phone tooltip goes, in screen points: under the button, or above it near the bottom. */
export interface TipPlace {
  left: number;
  width: number;
  /** Set when the tip goes under the button. */
  top?: number;
  /** Set when it goes above (measured from the screen's bottom, so its height doesn't matter). */
  bottom?: number;
  /** Where the arrow points, from the tip's left side. */
  arrow: number;
}

/**
 * Places a tip next to its button inside the screen, like the website's Floating UI: centred on
 * the button, moved in from the edges, and above the button when there is no room below.
 */
export function placePhoneTip(
  button: { x: number; y: number; width: number; height: number },
  screen: { width: number; height: number },
  tipWidth: number,
): TipPlace {
  const left = button.x + tipOffset(button.x, button.width, tipWidth, screen.width);
  const arrow = Math.max(10, Math.min(tipWidth - 10, button.x + button.width / 2 - left));
  const below = button.y + button.height + GAP + TIP_ROOM <= screen.height - EDGE;
  return below
    ? { left, width: tipWidth, top: button.y + button.height + GAP, arrow }
    : { left, width: tipWidth, bottom: screen.height - button.y + GAP, arrow };
}

/**
 * A button with a tooltip: screen readers read the tip as the hint, and a long press shows it
 * next to the button (phones have no hover), floating above everything and inside the screen.
 * A button with a `guide` opens the guide sheet instead: the steps and the buttons that go there.
 * `icon` buttons are round, 44 by 44, like the mockup, and show only the Lucide icon; `lead` puts
 * a small icon before the label.
 */
export function TipButton({
  label,
  tip,
  tone = 'outline',
  icon,
  lead,
  disabled = false,
  guide,
  onPress,
}: {
  label: string;
  tip: string;
  tone?: Tone;
  icon?: LucideIcon;
  lead?: LucideIcon;
  disabled?: boolean;
  /** A long press opens this guide (steps + links) instead of the short tip. */
  guide?: GuideId;
  onPress: () => void;
}) {
  const [tipAt, setTipAt] = useState<TipPlace | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const wrap = useRef<ComponentRef<typeof View>>(null);
  const screen = useWindowDimensions();
  const tipWidth = Math.min(260, screen.width - 2 * EDGE);
  const toggleTip = () => {
    if (guide) {
      setGuideOpen(true);
      return;
    }
    if (tipAt !== null) {
      setTipAt(null);
      return;
    }
    const at = wrap.current;
    if (!at) return;
    at.measureInWindow((x: number, y: number, width: number, height: number) => {
      setTipAt(placePhoneTip({ x, y, width, height }, screen, tipWidth));
    });
  };
  return (
    <View ref={wrap} style={[styles.tipWrap, tipAt !== null && styles.tipOpen]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={tip}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={onPress}
        onLongPress={toggleTip}
        style={({ pressed }) => [
          icon ? styles.icon : styles.button,
          styles[tone],
          disabled && styles.off,
          pressed && styles.pressed,
        ]}
      >
        {icon ? (
          <Icon icon={icon} size="md" color={textStyles[tone].color} />
        ) : (
          <View style={styles.labelRow}>
            {lead && <Icon icon={lead} size="sm" color={textStyles[tone].color} />}
            <Text style={[styles.text, textStyles[tone]]}>{label}</Text>
          </View>
        )}
      </Pressable>
      {/* In a see-through Modal: above every card and scroll view, so nothing cuts it off. */}
      <Modal
        visible={tipAt !== null}
        transparent
        statusBarTranslucent
        animationType="fade"
        onRequestClose={() => {
          setTipAt(null);
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tip}
          style={StyleSheet.absoluteFill}
          onPress={() => {
            setTipAt(null);
          }}
        >
          {tipAt && (
            <View
              testID="phone-tip"
              style={[
                styles.floating,
                { left: tipAt.left, width: tipAt.width },
                tipAt.top === undefined ? { bottom: tipAt.bottom } : { top: tipAt.top },
              ]}
            >
              {tipAt.top !== undefined && (
                <View style={[styles.arrow, styles.arrowUp, { left: tipAt.arrow - 6 }]} />
              )}
              <Text accessibilityRole="text" style={styles.tip}>
                {tip}
              </Text>
              {tipAt.bottom !== undefined && (
                <View style={[styles.arrow, styles.arrowDown, { left: tipAt.arrow - 6 }]} />
              )}
            </View>
          )}
        </Pressable>
      </Modal>
      {guide && (
        <GuideSheet
          id={guide}
          open={guideOpen}
          onClose={() => {
            setGuideOpen(false);
          }}
        />
      )}
    </View>
  );
}

/**
 * A coloured box for a state: info (grey), warn (amber), error (red). An alert puts the role on
 * its title text, so the buttons inside stay reachable for screen readers.
 */
export function Box({ tone, children }: { tone: 'info' | 'warn' | 'error'; children: ReactNode }) {
  return <View style={[styles.box, boxStyles[tone]]}>{children}</View>;
}

/** "Are you sure?" with a tick (yes) and an X (cancel), like the website. */
export function Confirm({
  question,
  yes,
  cancel,
  busy,
  onYes,
  onCancel,
}: {
  question: string;
  yes: string;
  cancel: string;
  busy: boolean;
  onYes: () => void;
  onCancel: () => void;
}) {
  return (
    <View style={styles.confirm}>
      <Text style={styles.confirmText}>{question}</Text>
      <TipButton label={yes} tip={yes} tone="danger" icon={Check} disabled={busy} onPress={onYes} />
      <TipButton label={cancel} tip={cancel} tone="no" icon={X} onPress={onCancel} />
    </View>
  );
}

export const peopleStyles = StyleSheet.create({
  page: { padding: 12, gap: 12 },
  card: { backgroundColor: colors.white, borderRadius: 14, padding: 14, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  title: { fontSize: 17, fontWeight: '700', color: colors.text },
  name: { fontSize: 16, fontWeight: '700', color: colors.text },
  bold: { fontWeight: '600' },
  text: { fontSize: 14, color: colors.text, lineHeight: 20 },
  small: { fontSize: 12, color: colors.muted, lineHeight: 17 },
  section: { fontSize: 12, fontWeight: '700', letterSpacing: 0.5, color: colors.muted },
  warnText: { fontSize: 13, color: '#7C2D12' },
  errorText: { fontSize: 13, color: '#7F1D1D' },
  error: { fontSize: 14, color: colors.redText },
  link: { fontSize: 13, color: colors.black, textDecorationLine: 'underline', minHeight: 24 },
  grow: { flex: 1 },
  input: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    minHeight: 44,
    fontSize: 15,
    color: colors.text,
    backgroundColor: colors.white,
  },
});

const styles = StyleSheet.create({
  tipWrap: { alignItems: 'flex-start' },
  // Above the buttons next to it, so the floating tip isn't covered.
  tipOpen: { zIndex: 20, elevation: 20 },
  floating: { position: 'absolute', alignItems: 'flex-start' },
  arrow: {
    width: 0,
    height: 0,
    borderLeftWidth: 6,
    borderRightWidth: 6,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
  },
  arrowUp: { borderBottomWidth: 6, borderBottomColor: colors.black },
  arrowDown: { borderTopWidth: 6, borderTopColor: colors.black },
  button: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  icon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  dark: { backgroundColor: colors.black },
  gold: { backgroundColor: colors.gold, borderWidth: 1, borderColor: colors.orange },
  outline: { backgroundColor: colors.white, borderWidth: 1.5, borderColor: colors.black },
  danger: { backgroundColor: colors.white, borderWidth: 1.5, borderColor: colors.redText },
  yes: { backgroundColor: colors.black },
  no: { backgroundColor: colors.white, borderWidth: 1.5, borderColor: colors.black },
  text: { fontSize: 14, fontWeight: '600' },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  off: { opacity: 0.5 },
  pressed: { opacity: 0.8 },
  tip: {
    maxWidth: 260,
    backgroundColor: colors.black,
    color: colors.white,
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    overflow: 'hidden',
  },
  box: { borderRadius: 14, padding: 14, gap: 8 },
  confirm: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.redBg,
    borderRadius: 12,
    padding: 10,
  },
  confirmText: { flex: 1, fontSize: 13, color: '#7F1D1D' },
});

const textStyles = StyleSheet.create({
  dark: { color: colors.gold },
  gold: { color: colors.black },
  outline: { color: colors.black },
  danger: { color: colors.redText },
  yes: { color: colors.gold },
  no: { color: colors.black },
});

const boxStyles = StyleSheet.create({
  info: { backgroundColor: colors.white },
  warn: { backgroundColor: colors.orangeBg },
  error: { backgroundColor: colors.redBg },
});
