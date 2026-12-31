import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse } from 'msw';
import { renderWithData } from '../../profile/test/render';
import {
  api,
  ME,
  myDesign,
  requests,
  SAVED_DESIGN,
  server,
  wordTemplate,
} from '../../profile/test/server';
import { LookPanel } from './LookPanel';

/** Changes save half a second after the last one. */
const SAVE_WAIT = { timeout: 3000 };

async function renderLook() {
  const user = userEvent.setup();
  const onSaved = vi.fn();
  renderWithData(<LookPanel onSaved={onSaved} />);
  // Style and templates load first: on a cold CI runner that can take over a second.
  await screen.findByRole('radio', { name: /Modern/ }, { timeout: 5000 });
  return { user, onSaved };
}

const updates = () => requests.filter((r) => r.operation === 'UpdateDocumentStyle');
const lastInput = () => updates().at(-1)?.variables['input'] as Record<string, unknown>;

describe('Look tab', () => {
  it('saves the template, colour, type and letter layout on its own', async () => {
    const { user, onSaved } = await renderLook();
    expect(screen.getByRole('radio', { name: /Classic/ })).toBeChecked();

    await user.click(screen.getByRole('radio', { name: /Modern/ }));
    await user.click(screen.getByRole('radio', { name: 'Teal' }));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Type' }), 'merriweather');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Cover letter layout' }), 'din');

    await waitFor(() => {
      expect(lastInput()).toEqual({
        resumeTemplate: 'modern',
        coverLetterLayout: 'din',
        accentColor: '0E7C66',
        font: 'merriweather',
        showPhoto: false,
        fontSize: null,
        margin: null,
        lineSpacing: 1,
        compact: false,
        skillsStyle: 'index',
        skillsBold: true,
        headingStyle: 'auto',
        datesSide: 'auto',
        bulletStyle: 'dot',
        designAccent: null,
      });
    }, SAVE_WAIT);
    // One save for the quick burst of changes, then the PDF is made again.
    expect(updates()).toHaveLength(1);
    expect(onSaved).toHaveBeenCalled();
    expect(await screen.findByRole('status')).toHaveTextContent('Saved');
  });

  it('sets text size, margins, line spacing and compact mode, and goes back to the template', async () => {
    const { user } = await renderLook();
    const size = screen.getByRole('slider', { name: 'Text size' });
    // Before you move it, the slider sits on the template's own size.
    expect(size).toHaveValue('11');
    expect(size).toHaveAttribute('aria-valuetext', '11 pt (template)');
    expect(screen.getByRole('button', { name: 'Reset to template' })).toBeDisabled();

    fireEvent.change(size, { target: { value: '10' } });
    fireEvent.change(screen.getByRole('slider', { name: 'Margins' }), { target: { value: '14' } });
    fireEvent.change(screen.getByRole('slider', { name: 'Line spacing' }), {
      target: { value: '1.15' },
    });
    await user.click(screen.getByRole('checkbox', { name: /Compact/ }));
    expect(size).toHaveAttribute('aria-valuetext', '10 pt');

    await waitFor(() => {
      expect(lastInput()).toMatchObject({
        fontSize: 10,
        margin: 14,
        lineSpacing: 1.15,
        compact: true,
      });
    }, SAVE_WAIT);

    await user.click(screen.getByRole('button', { name: 'Reset to template' }));
    await waitFor(() => {
      expect(lastInput()).toMatchObject({
        fontSize: null,
        margin: null,
        lineSpacing: 1,
        compact: false,
      });
    }, SAVE_WAIT);
  });

  it('sets skills lines, section titles, dates and bullets', async () => {
    const { user } = await renderLook();
    expect(screen.getByRole('radio', { name: 'Index' })).toBeChecked();
    await user.click(screen.getByRole('radio', { name: 'Lines' }));
    await user.click(screen.getByRole('radio', { name: 'Normal' }));
    await user.click(screen.getByRole('radio', { name: 'Bar' }));
    await user.click(screen.getByRole('radio', { name: 'Right' }));
    await user.click(screen.getByRole('radio', { name: 'Dash' }));
    await waitFor(() => {
      expect(lastInput()).toMatchObject({
        skillsStyle: 'lines',
        skillsBold: false,
        headingStyle: 'bar',
        datesSide: 'right',
        bulletStyle: 'dash',
      });
    }, SAVE_WAIT);
    expect(screen.getByRole('radio', { name: 'Lines' })).toBeChecked();
  });

  it('starts the sliders from the template you pick', async () => {
    const { user } = await renderLook();
    await user.click(screen.getByRole('radio', { name: /Compact/ }));
    expect(screen.getByRole('slider', { name: 'Text size' })).toHaveValue('10');
    expect(screen.getByRole('slider', { name: 'Margins' })).toHaveAttribute(
      'aria-valuetext',
      '15 mm (template)',
    );
  });

  it('shows the templates as small chips, without sample links or descriptions', async () => {
    await renderLook();
    expect(screen.getByRole('radio', { name: 'Compact' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Preview PDF/ })).not.toBeInTheDocument();
    expect(screen.queryByText('Small.')).not.toBeInTheDocument();
  });

  it('tells a normal user only that templates are not available now', async () => {
    await renderLook();
    expect(
      await screen.findByText(/PDF templates are not available right now/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/pnpm pdf:up/)).not.toBeInTheDocument();
  });

  it('tells an admin how to start the renderer when it is not running', async () => {
    server.use(
      api.query('Me', () => HttpResponse.json({ data: { me: { ...ME, role: 'ADMIN' } } })),
    );
    await renderLook();
    expect(await screen.findByText(/isn’t running/)).toHaveTextContent('pnpm pdf:up');
    // Without a photo, it can't be switched on.
    expect(screen.getByRole('checkbox', { name: 'Show my photo on the resume' })).toBeDisabled();
  });

  it('names the type each template uses, and hides Sans and Serif unless saved', async () => {
    await renderLook();
    const type = screen.getByRole('combobox', { name: 'Type' });
    const options = within(type).getAllByRole('option');
    expect(options[0]).toHaveTextContent('Same as template · Pagella');
    expect(options.map((o) => o.textContent)).not.toContain('Serif (Pagella)');
    expect(options.map((o) => o.textContent)).toContain('Merriweather');
  });

  it('lists My resume first in the toolbar, greyed out without a resume look', async () => {
    renderWithData(<LookPanel onSaved={vi.fn()} wide />);
    const template = await screen.findByRole(
      'combobox',
      { name: 'Resume template' },
      { timeout: 5000 },
    );
    await waitFor(() => {
      expect(within(template).getAllByRole('option')).toHaveLength(4);
    });
    const groups = template.querySelectorAll('optgroup');
    expect([...groups].map((g) => g.label)).toEqual(['From my resume', 'Other templates']);
    const mine = within(template).getByRole('option', { name: 'My resume (default)' });
    expect(mine).toBeDisabled();
    expect(within(template).getByRole('option', { name: 'Compact' })).toBeEnabled();
  });

  it('uses your own Word resume as My resume, and says what it found', async () => {
    wordTemplate.current = {
      language: 'en',
      fileName: 'Ada-CV.docx',
      usable: true,
      sections: ['PROFILE', 'EXPERIENCE'],
      warnings: ['Tables and text boxes below your header become normal paragraphs.'],
    };
    try {
      const { user } = await renderLook();
      await user.click(await screen.findByRole('radio', { name: 'My resume' }));
      expect(screen.getByText(/Ada-CV.docx/)).toBeInTheDocument();
      expect(screen.getByText(/Tables and text boxes/)).toBeInTheDocument();
      expect(screen.getByText(/keeps its own size and spacing/)).toBeInTheDocument();
      expect(screen.getByText(/keeps its own colours/)).toBeInTheDocument();
      const type = screen.getByRole('combobox', { name: 'Type' });
      expect(within(type).getAllByRole('option')[0]).toHaveTextContent(/^As in my resume$/);
      await waitFor(() => {
        expect(lastInput()).toMatchObject({ resumeTemplate: 'resume' });
      }, SAVE_WAIT);
    } finally {
      wordTemplate.current = null;
    }
  });

  it('uses the look read from your PDF: its colour first, its font named', async () => {
    myDesign.current = SAVED_DESIGN;
    try {
      const { user } = await renderLook();
      expect(await screen.findByRole('radio', { name: 'My resume' })).toBeChecked();
      expect(screen.getByRole('slider', { name: 'Text size' })).toHaveValue('10');
      expect(screen.getByRole('slider', { name: 'Margins' })).toHaveValue('15');
      // Your resume's colour is the first dot, and the one in use.
      const colours = within(screen.getByRole('radiogroup', { name: 'Accent colour' }));
      expect(colours.getAllByRole('radio')[0]).toHaveAccessibleName('From my resume');
      expect(colours.getByRole('radio', { name: 'From my resume' })).toBeChecked();
      // Times isn't one of our fonts: the PDF uses Pagella, the closest one.
      const type = screen.getByRole('combobox', { name: 'Type' });
      expect(within(type).getAllByRole('option')[0]).toHaveTextContent(
        'As in my resume · Pagella, like Times',
      );

      await user.click(screen.getByRole('radio', { name: 'Burgundy' }));
      await waitFor(() => {
        expect(lastInput()).toMatchObject({
          resumeTemplate: 'resume',
          accentColor: '1F4E79',
          designAccent: '7C2D12',
        });
      }, SAVE_WAIT);
      expect(screen.getByRole('radio', { name: 'Burgundy' })).toBeChecked();
    } finally {
      myDesign.current = null;
    }
  });
});
