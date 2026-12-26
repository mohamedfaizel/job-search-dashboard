import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Intl } from '@/test/intl';
import { FloatTip } from './FloatTip';
import { GlobalTips } from './GlobalTips';
import { GuideTip } from './GuideTip';
import { HelpInfo } from './HelpInfo';
import { InfoTip } from './InfoTip';
import { Tip } from './Tip';
import { TipButton } from './TipButton';

describe('one tooltip at a time', () => {
  it('closes the outer tip when the inner one opens: the tip nearest the pointer wins', () => {
    render(
      <Tip text="The whole bar">
        <div>
          <Tip text="Bold (Ctrl+B)">
            <button type="button">B</button>
          </Tip>
        </div>
      </Tip>,
    );
    const bar = screen.getByText('B').parentElement!;
    fireEvent.mouseEnter(bar);
    expect(screen.getByRole('tooltip')).toHaveTextContent('The whole bar');
    fireEvent.mouseEnter(screen.getByRole('button', { name: 'B' }));
    expect(screen.getAllByRole('tooltip')).toHaveLength(1);
    expect(screen.getByRole('tooltip')).toHaveTextContent('Bold (Ctrl+B)');
  });

  it('closes a button tip and a plain title tip when another opens or on a click', () => {
    render(
      <>
        <GlobalTips />
        <TipButton tip="Hide this job" tone="no" onClick={vi.fn()}>
          ✕
        </TipButton>
        <span title="A very long company name">A very…</span>
      </>,
    );
    const hide = screen.getByRole('button', { name: 'Hide this job' });
    fireEvent.mouseEnter(hide);
    expect(screen.getByRole('tooltip')).toHaveTextContent('Hide this job');

    fireEvent.mouseOver(screen.getByText('A very…'));
    const open = screen.getAllByRole('tooltip').filter((tip) => !tip.classList.contains('hidden'));
    expect(open).toHaveLength(1);
    expect(open[0]).toHaveTextContent('A very long company name');

    fireEvent.mouseEnter(hide);
    expect(screen.getByText('A very…')).toBeInTheDocument();
    expect(screen.queryByText('A very long company name')).not.toBeInTheDocument();

    fireEvent.pointerDown(document.body);
    expect(screen.getByRole('tooltip', { hidden: true })).toHaveClass('hidden');
  });

  it('closes on a click, and an open guide card closes the short tip (and the other way)', async () => {
    const user = userEvent.setup();
    render(
      <Intl>
        <Tip text="Run the search">
          <button type="button">Run</button>
        </Tip>
        <GuideTip id="braveKey" />
      </Intl>,
    );
    const run = screen.getByRole('button', { name: 'Run' });
    fireEvent.mouseEnter(run);
    expect(screen.getByRole('tooltip')).toBeInTheDocument();
    fireEvent.pointerDown(run);
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();

    fireEvent.mouseEnter(run);
    await user.click(screen.getByRole('button', { name: 'How to do it' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();

    act(() => {
      fireEvent.mouseEnter(run);
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('one look', () => {
  it('draws every short tip white with a gold top edge', () => {
    render(
      <FloatTip id="t" open anchor={{ current: null }}>
        Hi
      </FloatTip>,
    );
    const tip = screen.getByRole('tooltip');
    expect(tip).toHaveClass('bg-white', 'border-t-brand-400');
    expect(tip).not.toHaveClass('bg-[#111]');
  });
});

describe('HelpInfo: one ⓘ per place', () => {
  it('puts the short text at the top of the guide card when there is a guide', async () => {
    const user = userEvent.setup();
    render(
      <Intl>
        <HelpInfo label="About Brave" tip="At most 10 a day." guide="braveKey" />
      </Intl>,
    );
    expect(screen.getAllByRole('button')).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'About Brave' }));
    const card = await screen.findByRole('dialog');
    expect(card.querySelector('p:first-of-type')).toBeTruthy();
    expect(card).toHaveTextContent(/At most 10 a day\./);
    expect(card.textContent.indexOf('At most 10 a day.')).toBeLessThan(
      card.textContent.indexOf('Open Settings'),
    );
  });

  it('is the short tip alone without a guide, and nothing without either', () => {
    const { container, rerender } = render(<HelpInfo label="About it" tip="Short text" />);
    fireEvent.mouseEnter(screen.getByRole('button', { name: 'About it' }).parentElement!);
    expect(screen.getByRole('tooltip')).toHaveTextContent('Short text');
    rerender(<HelpInfo label="About it" />);
    expect(container).toBeEmptyDOMElement();
  });

  it('keeps InfoTip as a short tip', () => {
    render(<InfoTip label="About" text="More" />);
    expect(screen.getByRole('tooltip', { hidden: true })).toHaveTextContent('More');
  });
});
