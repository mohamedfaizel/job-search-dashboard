import type { ReactElement, Ref } from 'react';
import { cloneElement, useCallback, useState } from 'react';
import type { GestureResponderEvent } from 'react-native';
import { Modal, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { colors } from '../../lib/theme';

/** Space kept between a tooltip and the screen's edge. */
export const EDGE = 8;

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

/** Something a tip can be measured on: any native view (Pressable, Text, View…). */
interface Measurable {
  measureInWindow: (
    callback: (x: number, y: number, width: number, height: number) => void,
  ) => void;
}

/** Measures `node` on the screen and places its tip there (nothing when it is gone). */
export function measureTip(
  node: Measurable | null,
  screen: { width: number; height: number },
  onPlace: (at: TipPlace) => void,
) {
  if (!node) return;
  const tipWidth = Math.min(260, screen.width - 2 * EDGE);
  node.measureInWindow((x, y, width, height) => {
    onPlace(placePhoneTip({ x, y, width, height }, screen, tipWidth));
  });
}

/**
 * The white tip (gold top edge) with its small arrow, shown after a long press. It sits in a see-through Modal,
 * above every card and scroll view, so nothing cuts it off. A tap anywhere closes it.
 */
export function TipBubble({
  tip,
  at,
  onClose,
}: {
  tip: string;
  at: TipPlace | null;
  onClose: () => void;
}) {
  return (
    <Modal
      visible={at !== null}
      transparent
      statusBarTranslucent
      animationType="fade"
      onRequestClose={onClose}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={tip}
        style={StyleSheet.absoluteFill}
        onPress={onClose}
      >
        {at && (
          <View
            testID="phone-tip"
            style={[
              styles.floating,
              { left: at.left, width: at.width },
              at.top === undefined ? { bottom: at.bottom } : { top: at.top },
            ]}
          >
            {at.top !== undefined && (
              <View style={[styles.arrow, styles.arrowUp, { left: at.arrow - 6 }]} />
            )}
            <Text accessibilityRole="text" style={styles.tip}>
              {tip}
            </Text>
            {at.bottom !== undefined && (
              <View style={[styles.arrow, styles.arrowDown, { left: at.arrow - 6 }]} />
            )}
          </View>
        )}
      </Pressable>
    </Modal>
  );
}

/** The props Tip adds to its child: a Pressable or a Text has them. */
interface TipChildProps {
  ref?: Ref<Measurable>;
  accessibilityLabel?: string | undefined;
  accessibilityHint?: string | undefined;
  onLongPress?: ((event: GestureResponderEvent) => void) | null | undefined;
}

/** Sets the child's own ref (a callback or an object) too. */
function setRef(own: Ref<Measurable> | undefined, node: Measurable | null) {
  if (typeof own === 'function') own(node);
  else if (own) own.current = node;
}

/**
 * The phone's short tooltip on any Pressable or Text, like the website's <Tip>:
 * `<Tip text="Hide this job"><Pressable …/></Tip>`. Screen readers read the text as the hint, and
 * a long press shows it next to the element (phones have no hover). It adds no wrapper, so the
 * layout stays as it was.
 */
export function Tip({
  text,
  children,
}: {
  /** No text: the child shows as it is. */
  text: string | null | undefined;
  children: ReactElement<TipChildProps>;
}) {
  const [node, setNode] = useState<Measurable | null>(null);
  const [at, setAt] = useState<TipPlace | null>(null);
  const screen = useWindowDimensions();
  const own = children.props;
  const ownRef = own.ref;
  const ref = useCallback(
    (next: Measurable | null) => {
      setNode(next);
      setRef(ownRef, next);
    },
    [ownRef],
  );
  if (!text?.trim()) return children;
  return (
    <>
      {cloneElement(children, {
        ref,
        // An icon button whose tip is its name: screen readers say it once, not twice.
        accessibilityHint: text === own.accessibilityLabel ? own.accessibilityHint : text,
        onLongPress: (event: GestureResponderEvent) => {
          own.onLongPress?.(event);
          measureTip(node, screen, setAt);
        },
      })}
      <TipBubble
        tip={text}
        at={at}
        onClose={() => {
          setAt(null);
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  floating: { position: 'absolute', alignItems: 'flex-start' },
  arrow: {
    width: 0,
    height: 0,
    borderLeftWidth: 6,
    borderRightWidth: 6,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
  },
  // The arrow above meets the gold top edge; the one below meets the white card.
  arrowUp: { borderBottomWidth: 6, borderBottomColor: colors.gold },
  arrowDown: { borderTopWidth: 6, borderTopColor: colors.white },
  tip: {
    maxWidth: 260,
    // The one tooltip look, same as the website: white, a gold top edge, dark text.
    backgroundColor: colors.white,
    color: colors.text,
    borderWidth: 1,
    borderColor: colors.line,
    borderTopWidth: 4,
    borderTopColor: colors.gold,
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    overflow: 'hidden',
  },
});
