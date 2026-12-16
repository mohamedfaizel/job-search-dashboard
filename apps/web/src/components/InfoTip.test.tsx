import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { InfoTip } from './InfoTip';

describe('InfoTip', () => {
  it('describes its button with the tip text', () => {
    render(<InfoTip label="More about Skills" text="One skill per comma" />);
    const button = screen.getByRole('button', { name: 'More about Skills' });
    expect(button).toHaveAccessibleDescription('One skill per comma');
    // 24px to tap, even though the circle you see is 16px.
    expect(button).toHaveClass('h-6', 'w-6');
  });

  it('opens only from its own ⓘ, not from a field next to it', async () => {
    render(
      <details className="group" open>
        <summary>Settings</summary>
        <InfoTip label="More" text="Tip" />
        <input aria-label="Days" />
      </details>,
    );
    const tip = screen.getByRole('tooltip', { hidden: true });
    await userEvent.click(screen.getByRole('textbox', { name: 'Days' }));
    expect(tip).toHaveClass('hidden');
    await userEvent.hover(screen.getByRole('button', { name: 'More' }));
    expect(tip).toHaveClass('block');
    await userEvent.unhover(screen.getByRole('button', { name: 'More' }));
    expect(tip).toHaveClass('hidden');
    // A tap (focus) opens it too, and moving on closes it.
    await userEvent.tab();
    await userEvent.click(screen.getByRole('button', { name: 'More' }));
    expect(tip).toHaveClass('block');
    await userEvent.click(screen.getByRole('textbox', { name: 'Days' }));
    expect(tip).toHaveClass('hidden');
  });
});
