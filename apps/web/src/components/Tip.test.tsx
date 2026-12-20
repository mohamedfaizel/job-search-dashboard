import { fireEvent, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { Tip } from './Tip';

describe('Tip', () => {
  it('shows its text on hover and on keyboard focus, as the description', () => {
    render(
      <Tip text="Hide this job">
        <button type="button">Hide</button>
      </Tip>,
    );
    const button = screen.getByRole('button', { name: 'Hide' });
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    fireEvent.mouseEnter(button);
    expect(screen.getByRole('tooltip')).toHaveTextContent('Hide this job');
    expect(button).toHaveAccessibleDescription('Hide this job');
    fireEvent.mouseLeave(button);
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    expect(button).not.toHaveAttribute('aria-describedby');

    fireEvent.focus(button);
    expect(screen.getByRole('tooltip')).toHaveTextContent('Hide this job');
    // Focus moving inside keeps it open; leaving closes it.
    fireEvent.blur(button, { relatedTarget: button.firstChild });
    expect(screen.getByRole('tooltip')).toBeInTheDocument();
    fireEvent.blur(button, { relatedTarget: null });
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  it('names an icon-only button, keeps its own handlers, ref and description', () => {
    const onMouseEnter = vi.fn();
    const onFocus = vi.fn();
    const ref = createRef<HTMLButtonElement>();
    let called: HTMLElement | null = null;
    render(
      <>
        <p id="own">Costs one credit</p>
        <Tip text="Run the search">
          <button
            type="button"
            ref={ref}
            aria-describedby="own"
            onMouseEnter={onMouseEnter}
            onFocus={onFocus}
          >
            <svg aria-hidden="true" />
          </button>
        </Tip>
        <Tip text="Copy">
          <button
            type="button"
            ref={(node) => {
              called = node;
            }}
            aria-label="Copy the letter"
          />
        </Tip>
      </>,
    );
    const run = screen.getByRole('button', { name: 'Run the search' });
    expect(ref.current).toBe(run);
    expect(called).toBe(screen.getByRole('button', { name: 'Copy the letter' }));
    fireEvent.mouseEnter(run);
    fireEvent.focus(run);
    expect(onMouseEnter).toHaveBeenCalled();
    expect(onFocus).toHaveBeenCalled();
    expect(run).toHaveAccessibleDescription('Costs one credit Run the search');
  });

  it('shows no tip for an empty text', () => {
    render(
      <Tip text="  ">
        <button type="button">Save</button>
      </Tip>,
    );
    fireEvent.mouseEnter(screen.getByRole('button', { name: 'Save' }));
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  it('draws the tip inside an open dialog', () => {
    render(
      <dialog open>
        <Tip text="Close the job" prefer="below">
          <button type="button">Close</button>
        </Tip>
      </dialog>,
    );
    fireEvent.mouseEnter(screen.getByRole('button', { name: 'Close' }));
    expect(screen.getByRole('dialog')).toContainElement(screen.getByRole('tooltip'));
  });
});
