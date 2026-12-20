import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { act } from 'react';
import { EDIT_SAVED_SEARCH, OPEN_QUICK_PANEL } from '../../components/quickPanelEvents';
import { tipOf } from '../../test/tips';
import { AddJobsPage as App } from './AddJobsPage';
import { renderWithData } from './test/render';
import { SAVED, session } from './test/server';

describe('App tabs', () => {
  it('opens on the import form, with a button for your saved searches', async () => {
    renderWithData(<App />);

    expect(await screen.findByRole('tab', { name: 'Import jobs' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getAllByRole('tab')).toHaveLength(2);
    expect(screen.getByRole('heading', { name: 'Import from JobsPipe' })).toBeInTheDocument();
    // The list itself lives in the Quick panel; this button opens it there.
    expect(screen.queryByRole('heading', { name: /^Saved searches/ })).not.toBeInTheDocument();
    const saved = await screen.findByRole('button', { name: /^Saved searches\s*1$/ });
    expect(tipOf(saved)).toContain('Quick panel');
    const opened: unknown[] = [];
    const listen = (event: Event) => opened.push((event as CustomEvent).detail);
    window.addEventListener(OPEN_QUICK_PANEL, listen);
    await userEvent.click(saved);
    window.removeEventListener(OPEN_QUICK_PANEL, listen);
    expect(opened).toEqual(['saved']);

    await userEvent.click(screen.getByRole('tab', { name: 'Add a job by hand' }));
    expect(screen.getByRole('heading', { name: 'Add a job by hand' })).toBeVisible();
  });

  it('moves between tabs with the arrow keys', async () => {
    renderWithData(<App />);
    const imports = await screen.findByRole('tab', { name: 'Import jobs' });

    imports.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Add a job by hand' })).toHaveFocus();
    expect(screen.getByRole('heading', { name: 'Add a job by hand' })).toBeVisible();

    await userEvent.keyboard('{ArrowRight}');
    expect(imports).toHaveFocus();
  });

  it('keeps what you typed when you switch away and back', async () => {
    renderWithData(<App />);
    await userEvent.click(await screen.findByRole('tab', { name: 'Add a job by hand' }));
    await userEvent.type(screen.getByRole('textbox', { name: /^Job title/ }), 'Frontend engineer');

    await userEvent.click(screen.getByRole('tab', { name: 'Import jobs' }));
    await userEvent.click(screen.getByRole('tab', { name: 'Add a job by hand' }));

    expect(screen.getByRole('textbox', { name: /^Job title/ })).toHaveValue('Frontend engineer');
  });

  it('fills the form when you press Edit on a saved search in the Quick panel', async () => {
    renderWithData(<App />);
    await userEvent.click(await screen.findByRole('tab', { name: 'Add a job by hand' }));

    act(() => {
      window.dispatchEvent(new CustomEvent(EDIT_SAVED_SEARCH, { detail: SAVED }));
    });

    // Back on the import tab, with the search in the form.
    expect(screen.getByRole('tab', { name: 'Import jobs' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByLabelText(/^Save as/)).toHaveValue('Frontend in Berlin');
  });

  it('fills the form from ?edit= when Edit came from another page', async () => {
    window.history.replaceState(null, '', '/jobs/add?edit=1');
    try {
      renderWithData(<App />);
      await waitFor(() => {
        expect(screen.getByLabelText(/^Save as/)).toHaveValue('Frontend in Berlin');
      });
    } finally {
      window.history.replaceState(null, '', '/');
    }
  });

  it('leaves the form empty when ?edit= names no saved search', async () => {
    window.history.replaceState(null, '', '/jobs/add?edit=99');
    try {
      renderWithData(<App />);
      await screen.findByRole('button', { name: /^Saved searches\s*1$/ });
      expect(screen.getByLabelText(/^Save as/)).toHaveValue('');
    } finally {
      window.history.replaceState(null, '', '/');
    }
  });

  it('shows the import history under both tabs', async () => {
    renderWithData(<App />);

    for (const name of ['Import jobs', 'Add a job by hand']) {
      await userEvent.click(await screen.findByRole('tab', { name }));
      expect(screen.getByRole('heading', { name: 'Import history' })).toBeVisible();
    }
  });

  it('lets a regular user add jobs too, with no "Open Settings" line on top', async () => {
    session.user = { ...session.user, role: 'USER' };
    renderWithData(<App />);

    expect(await screen.findByRole('checkbox', { name: /^JobsPipe/ })).toBeInTheDocument();
    expect(screen.queryByText(/use the token in your Settings/)).not.toBeInTheDocument();
    expect(screen.getAllByRole('tab').length).toBeGreaterThan(0);
  });
});
