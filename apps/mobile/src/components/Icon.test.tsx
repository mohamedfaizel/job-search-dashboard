import { render, screen } from '@testing-library/react-native';
import type { LucideIcon } from 'lucide-react-native';
import { Bell } from 'lucide-react-native';
import { colors } from '../lib/theme';
import { Icon, ICON_SIZE, ICON_STROKE, IconText } from './Icon';

/** A stand-in Lucide icon that remembers the props Icon gives it. */
function fakeGlyph() {
  const glyph = jest.fn(() => null);
  const propsOf = () => (glyph.mock.calls[0] as unknown as [Record<string, unknown>])[0];
  return { glyph: glyph as unknown as LucideIcon, propsOf };
}

describe('Icon', () => {
  it('draws a real Lucide icon', async () => {
    await render(<Icon icon={Bell} />);
  });

  it('draws a 16 point icon in the text colour, hidden from screen readers', async () => {
    const { glyph, propsOf } = fakeGlyph();
    await render(<Icon icon={glyph} />);
    expect(propsOf()).toMatchObject({
      size: 16,
      color: colors.text,
      accessible: false,
      importantForAccessibility: 'no-hide-descendants',
      accessibilityElementsHidden: true,
    });
  });

  it.each(Object.entries(ICON_SIZE))(
    'keeps the line at 1.75 points for %s (%i)',
    async (size, px) => {
      const { glyph, propsOf } = fakeGlyph();
      await render(<Icon icon={glyph} size={size as keyof typeof ICON_SIZE} color={colors.gold} />);
      const props = propsOf();
      expect(props.size).toBe(px);
      expect(props.color).toBe(colors.gold);
      expect(((props.strokeWidth as number) * px) / 24).toBeCloseTo(ICON_STROKE);
    },
  );
});

describe('IconText', () => {
  it('puts the icon before the text, or after it', async () => {
    const before = fakeGlyph();
    await render(<IconText icon={before.glyph}>Saved</IconText>);
    expect(screen.getByText('Saved')).toBeOnTheScreen();
    expect(before.propsOf()).toMatchObject({ size: ICON_SIZE.xs, color: colors.text });

    const after = fakeGlyph();
    await render(
      <IconText icon={after.glyph} after size="sm" color={colors.gold}>
        Open the page
      </IconText>,
    );
    expect(screen.getByText('Open the page')).toBeOnTheScreen();
    expect(after.propsOf()).toMatchObject({ size: ICON_SIZE.sm, color: colors.gold });
  });
});
