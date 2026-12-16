import { placeTip } from './FloatTip';

const SCREEN = { width: 390, height: 844 };

describe('placeTip', () => {
  it('centres the tip under its button', () => {
    expect(
      placeTip({ left: 100, top: 100, bottom: 132, width: 32 }, { width: 80, height: 24 }, SCREEN),
    ).toEqual({ left: 76, top: 138 });
  });

  it('moves it in from the right and left edges', () => {
    expect(
      placeTip({ left: 370, top: 100, bottom: 132, width: 20 }, { width: 200, height: 24 }, SCREEN)
        .left,
    ).toBe(182);
    expect(
      placeTip({ left: 0, top: 100, bottom: 132, width: 20 }, { width: 200, height: 24 }, SCREEN)
        .left,
    ).toBe(8);
  });

  it('goes above when there is no room below, and above when asked if it fits', () => {
    expect(
      placeTip({ left: 100, top: 800, bottom: 832, width: 32 }, { width: 80, height: 40 }, SCREEN)
        .top,
    ).toBe(754);
    expect(
      placeTip(
        { left: 100, top: 100, bottom: 132, width: 32 },
        { width: 80, height: 40 },
        SCREEN,
        'above',
      ).top,
    ).toBe(54);
    // No room above: below after all.
    expect(
      placeTip(
        { left: 100, top: 10, bottom: 42, width: 32 },
        { width: 80, height: 40 },
        SCREEN,
        'above',
      ).top,
    ).toBe(48);
  });
});
