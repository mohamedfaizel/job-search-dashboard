import type { ReactNode } from 'react';
import { useMemo, useState } from 'react';
import type { PanResponderCallbacks } from 'react-native';
import { Animated, PanResponder, StyleSheet, Text, View } from 'react-native';
import { colors } from '../lib/theme';

/** How far (points) a row must be pulled before letting go counts. */
export const SWIPE_DISTANCE = 80;

/** Pulled right far enough: "right"; left: "left"; less: nothing. */
export function swipeChoice(dx: number): 'right' | 'left' | null {
  if (dx >= SWIPE_DISTANCE) return 'right';
  if (dx <= -SWIPE_DISTANCE) return 'left';
  return null;
}

/** Only a sideways pull is a swipe, so scrolling the list up and down still works. */
export function isSideways(dx: number, dy: number): boolean {
  return Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 2;
}

/** What the row does now, read when you let go. */
export interface SwipeTargets {
  onRight: () => void;
  onLeft: () => void;
  canRight: boolean;
}

/**
 * The pull itself: the row follows your finger (not to the right when there is no right
 * action), and letting go far enough runs that side's action; then the row springs back.
 */
export function swipeHandlers(
  x: Animated.Value,
  targets: () => SwipeTargets,
): PanResponderCallbacks {
  const springBack = () => {
    Animated.spring(x, { toValue: 0, useNativeDriver: true }).start();
  };
  return {
    onMoveShouldSetPanResponder: (_e, g) => isSideways(g.dx, g.dy),
    onPanResponderMove: (_e, g) => {
      x.setValue(g.dx > 0 && !targets().canRight ? 0 : g.dx);
    },
    onPanResponderRelease: (_e, g) => {
      const choice = swipeChoice(g.dx);
      const now = targets();
      if (choice === 'right' && now.canRight) now.onRight();
      if (choice === 'left') now.onLeft();
      springBack();
    },
    onPanResponderTerminate: springBack,
  };
}

/**
 * A list row you can pull sideways: right for one action (green, e.g. Bookmark), left for the
 * other (red, e.g. Hide). The words show under the row while you pull. Built on React Native's
 * own PanResponder, so it needs no extra package. Screen readers use the row's actions instead.
 */
export function SwipeRow({
  rightLabel,
  leftLabel,
  onRight,
  onLeft,
  children,
}: {
  rightLabel: string | null;
  leftLabel: string;
  onRight: () => void;
  onLeft: () => void;
  children: ReactNode;
}) {
  const [x] = useState(() => new Animated.Value(0));
  const canRight = rightLabel !== null;
  // Made again when the actions change; a pull itself never re-renders the row.
  const pan = useMemo(
    () => PanResponder.create(swipeHandlers(x, () => ({ onRight, onLeft, canRight }))),
    [x, onRight, onLeft, canRight],
  );
  return (
    <View style={styles.wrap}>
      <View style={styles.under} importantForAccessibility="no-hide-descendants">
        <Text style={[styles.label, styles.right]}>{rightLabel}</Text>
        <Text style={[styles.label, styles.left]}>{leftLabel}</Text>
      </View>
      <Animated.View style={{ transform: [{ translateX: x }] }} {...pan.panHandlers}>
        {children}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { overflow: 'hidden' },
  under: { ...StyleSheet.absoluteFill, flexDirection: 'row' },
  label: {
    flex: 1,
    textAlignVertical: 'center',
    paddingHorizontal: 18,
    fontSize: 14,
    fontWeight: '700',
    color: colors.white,
    paddingTop: 28,
  },
  right: { backgroundColor: colors.green },
  left: { backgroundColor: colors.redText, textAlign: 'right' },
});
