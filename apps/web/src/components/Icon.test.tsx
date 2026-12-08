import { render, screen } from '@testing-library/react';
import { Bell, Check } from 'lucide-react';
import { Icon, ICON_SIZE, ICON_STROKE } from './Icon';
import * as Nav from './NavIcons';
import { TipButton } from './TipButton';

const svgOf = (container: HTMLElement) => container.querySelector('svg')!;

describe('Icon', () => {
  it('draws a 16 px Lucide icon with the one line width, hidden from screen readers', () => {
    const { container } = render(<Icon icon={Bell} />);
    const svg = svgOf(container);
    expect(svg).toHaveAttribute('width', '16');
    expect(svg).toHaveAttribute('height', '16');
    expect(svg).toHaveAttribute('stroke-width', String(ICON_STROKE));
    expect(svg).toHaveAttribute('stroke', 'currentColor');
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    // The line stays 1.75 px whatever the size, so small icons look as strong as big ones.
    expect(svg.querySelector('path')).toHaveAttribute('vector-effect', 'non-scaling-stroke');
    expect(svg).toHaveClass('shrink-0');
  });

  it.each(Object.entries(ICON_SIZE))('has the %s size of %i px', (size, px) => {
    const { container } = render(<Icon icon={Check} size={size as keyof typeof ICON_SIZE} />);
    expect(svgOf(container)).toHaveAttribute('width', String(px));
  });

  it('keeps extra classes', () => {
    const { container } = render(<Icon icon={Check} className="text-red-600" />);
    expect(svgOf(container)).toHaveClass('shrink-0', 'text-red-600');
  });
});

describe('NavIcons', () => {
  it.each(Object.entries(Nav))('%s is a Lucide icon in the shared style', (name, NavIcon) => {
    const { container } = render(<NavIcon size="md" className="text-slate-600" />);
    const svg = svgOf(container);
    expect(svg).toHaveAttribute('width', '20');
    expect(svg).toHaveAttribute('stroke-width', String(ICON_STROKE));
    expect(svg).toHaveClass('lucide', 'text-slate-600');
    expect(NavIcon.displayName).toMatch(/Icon$/);
    expect(name).toMatch(/Icon$/);
  });
});

describe('TipButton with an icon', () => {
  it('shows the icon and keeps the tooltip as its name', () => {
    const { container } = render(
      <TipButton tip="Approve" tone="yes" icon={Check} onClick={() => {}} />,
    );
    expect(screen.getByRole('button', { name: 'Approve' })).toHaveAccessibleDescription('Approve');
    expect(container.querySelector('svg.lucide-check')).toHaveAttribute('width', '16');
  });

  it('still shows a text symbol for buttons not moved yet', () => {
    render(
      <TipButton tip="Old" tone="plain" onClick={() => {}}>
        ✎
      </TipButton>,
    );
    expect(screen.getByRole('button', { name: 'Old' })).toHaveTextContent('✎');
  });
});
