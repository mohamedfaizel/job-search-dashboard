import { act, fireEvent, render, screen } from '@testing-library/react';
import { GlobalTips, isCut, takeTitle, tipOwner } from './GlobalTips';

function page() {
  return render(
    <>
      <GlobalTips />
      <button type="button" title="Delete this job">
        <svg aria-hidden="true" />
      </button>
      <button type="button" title="Opens the job">
        Open
      </button>
      <div data-no-tip>
        <span title="Hidden tip">No tip here</span>
      </div>
      <span title="   ">Blank</span>
    </>,
  );
}

describe('GlobalTips', () => {
  it("shows the app's own tip instead of the browser's, and hides it again", () => {
    page();
    const icon = screen.getByRole('button', { name: 'Delete this job' });
    // The title moved to data-tip; an icon button keeps its name as aria-label.
    act(() => {
      fireEvent.mouseOver(icon);
    });
    expect(icon).not.toHaveAttribute('title');
    expect(icon).toHaveAttribute('aria-label', 'Delete this job');
    expect(screen.getByRole('tooltip')).toHaveTextContent('Delete this job');
    expect(icon).toHaveAttribute('aria-describedby', 'app-tip');

    // Moving inside the same button keeps it; leaving hides it.
    act(() => {
      fireEvent.mouseOut(icon, { relatedTarget: icon.firstChild });
    });
    expect(screen.getByRole('tooltip')).toBeInTheDocument();
    act(() => {
      fireEvent.mouseOut(icon, { relatedTarget: document.body });
    });
    expect(screen.queryByRole('tooltip')).toBeNull();
    expect(icon).not.toHaveAttribute('aria-describedby');
  });

  it('shows on keyboard focus, and a click closes it', () => {
    page();
    const open = screen.getByRole('button', { name: 'Open' });
    act(() => {
      fireEvent.focusIn(open);
    });
    expect(screen.getByRole('tooltip')).toHaveTextContent('Opens the job');
    // A button with its own text gets no extra aria-label.
    expect(open).not.toHaveAttribute('aria-label');
    act(() => {
      fireEvent.pointerDown(open);
    });
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('skips blank titles and places that ask for no tips', () => {
    page();
    act(() => {
      fireEvent.mouseOver(screen.getByText('No tip here'));
      fireEvent.mouseOver(screen.getByText('Blank'));
    });
    expect(screen.queryByRole('tooltip')).toBeNull();
    expect(tipOwner(null)).toBeNull();
    // Leaving when no tip shows does nothing.
    act(() => {
      fireEvent.mouseOut(document.body);
    });
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('shows a cut-off-only tip just when the text does not fit', () => {
    render(
      <>
        <GlobalTips />
        <span data-tip="A very long job title" data-tip-cut>
          A very long job title
        </span>
      </>,
    );
    const title = screen.getByText('A very long job title');
    // The test page has no layout: the text fits, so no tip.
    act(() => {
      fireEvent.mouseOver(title);
    });
    expect(screen.queryByRole('tooltip')).toBeNull();
    act(() => {
      fireEvent.mouseOut(title, { relatedTarget: document.body });
    });
    // Now it is wider than its cell.
    Object.defineProperty(title, 'scrollWidth', { configurable: true, value: 300 });
    Object.defineProperty(title, 'clientWidth', { configurable: true, value: 120 });
    expect(isCut(title)).toBe(true);
    act(() => {
      fireEvent.mouseOver(title);
    });
    expect(screen.getByRole('tooltip')).toHaveTextContent('A very long job title');
  });

  it('reads a tip that already moved to data-tip', () => {
    const el = document.createElement('span');
    el.setAttribute('data-tip', 'Saved');
    expect(takeTitle(el)).toBe('Saved');
  });

  it('draws the tip inside an open dialog', () => {
    render(
      <>
        <GlobalTips />
        <dialog open>
          <button type="button" title="Close the window">
            X
          </button>
        </dialog>
      </>,
    );
    const close = screen.getByRole('button', { name: 'X' });
    act(() => {
      fireEvent.mouseOver(close);
    });
    expect(close.closest('dialog')).toContainElement(screen.getByRole('tooltip'));
  });
});
