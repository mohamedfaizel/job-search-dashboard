import { fireEvent, screen } from '@testing-library/react-native';
import type { ComponentRef } from 'react';
import { createRef } from 'react';
import { Pressable, Text } from 'react-native';
import { renderApp } from '../../test/render';
import { measureTip, Tip } from './Tip';

type MeasureCb = (x: number, y: number, width: number, height: number) => void;

/** Test refs have no real layout: this one reports a 44 px button at (20, 100). */
function measured(node: { measureInWindow: (cb: MeasureCb) => void } | null) {
  if (node) {
    node.measureInWindow = (cb: MeasureCb) => {
      cb(20, 100, 44, 44);
    };
  }
}

describe('Tip (phone)', () => {
  it('reads as the hint and shows on a long press, next to the element', async () => {
    const onLongPress = jest.fn();
    await renderApp(
      <Tip text="Hide this job">
        <Pressable accessibilityRole="button" ref={measured} onLongPress={onLongPress}>
          <Text>Hide</Text>
        </Pressable>
      </Tip>,
    );
    const button = screen.getByRole('button', { name: 'Hide' });
    expect(button.props.accessibilityHint).toBe('Hide this job');
    await fireEvent(button, 'longPress');
    expect(onLongPress).toHaveBeenCalled();
    expect(screen.getByTestId('phone-tip')).toHaveStyle({ top: 150 });
    // The one tooltip look, as on the website: white with a gold top edge.
    expect(screen.getByText('Hide this job')).toHaveStyle({
      backgroundColor: '#FFFFFF',
      borderTopColor: '#FFCE00',
    });
    await fireEvent.press(screen.getByText('Hide this job'));
    expect(screen.queryByTestId('phone-tip')).toBeNull();
  });

  it('does not repeat an icon button’s name as its hint, and keeps an object ref', async () => {
    const ref = createRef<ComponentRef<typeof Text>>();
    await renderApp(
      <>
        <Tip text="Close">
          <Pressable accessibilityRole="button" accessibilityLabel="Close" />
        </Tip>
        <Tip text="Only the first 20 lines">
          <Text ref={ref}>Preview</Text>
        </Tip>
      </>,
    );
    expect(screen.getByRole('button', { name: 'Close' }).props.accessibilityHint).toBeUndefined();
    expect(ref.current).not.toBeNull();
    expect(screen.getByText('Preview').props.accessibilityHint).toBe('Only the first 20 lines');
  });

  it('shows the element as it is when there is no text', async () => {
    await renderApp(
      <Tip text=" ">
        <Pressable accessibilityRole="button" accessibilityHint="Own hint">
          <Text>Save</Text>
        </Pressable>
      </Tip>,
    );
    const button = screen.getByRole('button', { name: 'Save' });
    expect(button.props.accessibilityHint).toBe('Own hint');
    await fireEvent(button, 'longPress');
    expect(screen.queryByTestId('phone-tip')).toBeNull();
  });

  it('goes above an element near the bottom, and skips an element that is gone', async () => {
    await renderApp(
      <Tip text="Delete for good">
        <Pressable
          accessibilityRole="button"
          ref={(node) => {
            if (node) {
              (node as unknown as { measureInWindow: (cb: MeasureCb) => void }).measureInWindow = (
                cb: MeasureCb,
              ) => {
                cb(20, 5000, 44, 44);
              };
            }
          }}
        >
          <Text>Delete</Text>
        </Pressable>
      </Tip>,
    );
    await fireEvent(screen.getByRole('button', { name: 'Delete' }), 'longPress');
    expect(screen.getByTestId('phone-tip').props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({ bottom: expect.any(Number) })]),
    );
    const onPlace = jest.fn();
    measureTip(null, { width: 390, height: 800 }, onPlace);
    expect(onPlace).not.toHaveBeenCalled();
  });
});
