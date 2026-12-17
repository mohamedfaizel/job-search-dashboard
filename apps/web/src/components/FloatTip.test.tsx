import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { TipButton } from './TipButton';

/** A box on the screen, as getBoundingClientRect gives it. */
function box(left: number, top: number, width: number, height: number): DOMRect {
  return {
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    x: left,
    y: top,
    toJSON: () => ({}),
  };
}

/** The tip's own size, as Floating UI measures it. */
function sized(tip: HTMLElement, width: number, height: number) {
  Object.defineProperty(tip, 'offsetWidth', { value: width, configurable: true });
  Object.defineProperty(tip, 'offsetHeight', { value: height, configurable: true });
  tip.getBoundingClientRect = () => box(0, 0, width, height);
}

/** Where the tip was moved to (Floating UI places it with a transform). */
function placeOf(tip: HTMLElement): { x: number; y: number } {
  const match = /translate\((-?[\d.]+)px, (-?[\d.]+)px\)/.exec(tip.style.transform);
  return { x: Number(match?.[1] ?? 0), y: Number(match?.[2] ?? 0) };
}

describe('FloatTip', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'innerWidth', { value: 1200, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true });
    // Floating UI keeps tips inside the page's visible width and height.
    const html = document.documentElement;
    Object.defineProperty(html, 'clientWidth', { value: 1200, configurable: true });
    Object.defineProperty(html, 'clientHeight', { value: 800, configurable: true });
  });

  it('shows next to its button every time it opens, not in the top-left corner', async () => {
    render(
      <TipButton tip="Hide this job" tone="no" onClick={() => undefined}>
        ✕
      </TipButton>,
    );
    const button = screen.getByRole('button', { name: 'Hide this job' });
    button.getBoundingClientRect = () => box(600, 400, 32, 32);
    const tip = screen.getByRole('tooltip', { hidden: true });
    sized(tip, 90, 24);

    for (let round = 0; round < 2; round += 1) {
      fireEvent.mouseEnter(button);
      await waitFor(() => {
        // Above the button (preferred), centred on it.
        expect(placeOf(tip).y).toBeGreaterThan(300);
      });
      expect(placeOf(tip).x).toBeGreaterThan(500);
      expect(tip).toHaveClass('block');
      fireEvent.mouseLeave(button);
      expect(tip).toHaveClass('hidden');
    }
  });

  it('stays inside the screen next to the right edge', async () => {
    render(
      <TipButton tip="A rather long tooltip text" tone="plain" onClick={() => undefined}>
        ?
      </TipButton>,
    );
    const button = screen.getByRole('button', { name: 'A rather long tooltip text' });
    button.getBoundingClientRect = () => box(1180, 400, 20, 20);
    const tip = screen.getByRole('tooltip', { hidden: true });
    sized(tip, 200, 24);
    fireEvent.focus(button);
    await waitFor(() => {
      expect(placeOf(tip).x).toBeGreaterThan(0);
    });
    expect(placeOf(tip).x + 200).toBeLessThanOrEqual(1200 - 8);
  });
});
