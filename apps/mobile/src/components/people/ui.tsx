import type { LucideIcon } from 'lucide-react-native';
import { Check, X } from 'lucide-react-native';
import type { ComponentRef, ReactNode } from 'react';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { colors } from '../../lib/theme';
import { Icon } from '../Icon';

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

/**
 * A button with a tooltip: screen readers read the tip as the hint, and a long press shows it
 * under the button (phones have no hover), floating over what is below and inside the screen. `icon` buttons are round, 44 by 44, like the mockup,
 * and show only the Lucide icon; `lead` puts a small icon before the label.
 */
export function TipButton({
  label,
  tip,
  tone = 'outline',
  icon,
  lead,
  disabled = false,
  onPress,
}: {
  label: string;
  tip: string;
  tone?: Tone;
  icon?: LucideIcon;
  lead?: LucideIcon;
  disabled?: boolean;
  onPress: () => void;
}) {
  const [tipAt, setTipAt] = useState<number | null>(null);
  const wrap = useRef<ComponentRef<typeof View>>(null);
  const screen = useWindowDimensions().width;
  const tipWidth = Math.min(260, screen - 2 * EDGE);
  const toggleTip = () => {
    if (tipAt !== null) {
      setTipAt(null);
      return;
    }
    const at = wrap.current;
    if (!at) return;
    at.measureInWindow((x: number, _y: number, width: number) => {
      setTipAt(tipOffset(x, width, tipWidth, screen));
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
      {tipAt !== null && (
        <Text
          accessibilityRole="text"
          onPress={() => {
            setTipAt(null);
          }}
          style={[styles.tip, styles.floating, { left: tipAt, width: tipWidth }]}
        >
          {tip}
        </Text>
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
  floating: { position: 'absolute', top: '100%' },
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
    marginTop: 4,
    maxWidth: 260,
    backgroundColor: colors.black,
    color: colors.white,
    fontSize: 12,
    borderRadius: 6,
    padding: 6,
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
