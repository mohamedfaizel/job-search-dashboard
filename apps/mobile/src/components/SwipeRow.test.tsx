import { render, screen } from '@testing-library/react-native';
import type { GestureResponderEvent, PanResponderGestureState } from 'react-native';
import { Animated, Text } from 'react-native';
import { isSideways, SWIPE_DISTANCE, swipeChoice, swipeHandlers, SwipeRow } from './SwipeRow';

const event = {} as GestureResponderEvent;
const gesture = (dx: number, dy = 0) => ({ dx, dy }) as PanResponderGestureState;

describe('swipeChoice', () => {
  it('needs a long enough pull', () => {
    expect(swipeChoice(SWIPE_DISTANCE)).toBe('right');
    expect(swipeChoice(-SWIPE_DISTANCE)).toBe('left');
    expect(swipeChoice(SWIPE_DISTANCE - 1)).toBeNull();
    expect(swipeChoice(0)).toBeNull();
  });
});

describe('isSideways', () => {
  it('takes clear sideways pulls only, so the list still scrolls', () => {
    expect(isSideways(40, 5)).toBe(true);
    expect(isSideways(-40, 5)).toBe(true);
    expect(isSideways(10, 0)).toBe(false);
    expect(isSideways(40, 30)).toBe(false);
  });
});

describe('swipeHandlers', () => {
  function setup(canRight = true) {
    const x = new Animated.Value(0);
    const onRight = jest.fn();
    const onLeft = jest.fn();
    const handlers = swipeHandlers(x, () => ({ onRight, onLeft, canRight }));
    return { x, onRight, onLeft, handlers };
  }

  it('starts only on a sideways pull', () => {
    const { handlers } = setup();
    expect(handlers.onMoveShouldSetPanResponder?.(event, gesture(50, 2))).toBe(true);
    expect(handlers.onMoveShouldSetPanResponder?.(event, gesture(2, 50))).toBe(false);
  });

  it('runs the right action on a long pull right', () => {
    const { x, onRight, onLeft, handlers } = setup();
    handlers.onPanResponderMove?.(event, gesture(100));
    expect((x as unknown as { __getValue: () => number }).__getValue()).toBe(100);
    handlers.onPanResponderRelease?.(event, gesture(100));
    expect(onRight).toHaveBeenCalledTimes(1);
    expect(onLeft).not.toHaveBeenCalled();
  });

  it('runs the left action on a long pull left', () => {
    const { onRight, onLeft, handlers } = setup();
    handlers.onPanResponderRelease?.(event, gesture(-100));
    expect(onLeft).toHaveBeenCalledTimes(1);
    expect(onRight).not.toHaveBeenCalled();
  });

  it('does nothing on a short pull', () => {
    const { onRight, onLeft, handlers } = setup();
    handlers.onPanResponderRelease?.(event, gesture(30));
    handlers.onPanResponderTerminate?.(event, gesture(30));
    expect(onRight).not.toHaveBeenCalled();
    expect(onLeft).not.toHaveBeenCalled();
  });

  it('stays put and does nothing to the right when there is no right action', () => {
    const { x, onRight, handlers } = setup(false);
    handlers.onPanResponderMove?.(event, gesture(100));
    expect((x as unknown as { __getValue: () => number }).__getValue()).toBe(0);
    handlers.onPanResponderRelease?.(event, gesture(100));
    expect(onRight).not.toHaveBeenCalled();
  });
});

describe('SwipeRow', () => {
  it('shows the row with both actions under it', async () => {
    await render(
      <SwipeRow rightLabel="Bookmark" leftLabel="Hide" onRight={jest.fn()} onLeft={jest.fn()}>
        <Text>Data Engineer</Text>
      </SwipeRow>,
    );
    expect(screen.getByText('Data Engineer')).toBeOnTheScreen();
    expect(screen.getByText('Bookmark', { includeHiddenElements: true })).toBeOnTheScreen();
    expect(screen.getByText('Hide', { includeHiddenElements: true })).toBeOnTheScreen();
  });
});
