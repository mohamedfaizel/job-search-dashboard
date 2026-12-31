import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse } from 'msw';
import { renderWithData } from '../../profile/test/render';
import {
  api,
  myDesign,
  requests,
  SAVED_DESIGN,
  server,
  wordTemplate,
} from '../../profile/test/server';
import { MyResumeLook } from './MyResumeLook';

describe('My resume look line', () => {
  afterEach(() => {
    myDesign.current = null;
    wordTemplate.current = null;
  });

  it('shows nothing without a resume file', async () => {
    const { container } = renderWithData(<MyResumeLook />);
    await new Promise((r) => setTimeout(r, 300));
    expect(container).toBeEmptyDOMElement();
  });

  it('shows what was read from your PDF, and reads it again', async () => {
    myDesign.current = SAVED_DESIGN;
    const user = userEvent.setup();
    renderWithData(<MyResumeLook />);
    expect(await screen.findByText('Look read from your resume.')).toBeInTheDocument();
    const chips = within(screen.getByRole('list', { name: 'What was read from your resume' }));
    expect(chips.getByText('Colour #1E3A5F')).toBeInTheDocument();
    expect(chips.getByText('Times')).toBeInTheDocument();
    expect(chips.getByText('Centred header')).toBeInTheDocument();
    expect(chips.getByText('Dates on the right')).toBeInTheDocument();
    expect(screen.getByText(/Your resume has two columns/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Read the look again' }));
    expect(requests).toContainEqual({ operation: 'ReadResumeLook', variables: {} });
  });

  it('says when your Word file is the template', async () => {
    wordTemplate.current = {
      language: 'en',
      fileName: 'Ada-CV.docx',
      usable: true,
      sections: ['PROFILE'],
      warnings: [],
    };
    renderWithData(<MyResumeLook />);
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Your Word file is used as your template “My resume”.',
    );
  });

  it('says Classic is used when the look could not be read', async () => {
    server.use(
      api.query('DocumentTemplates', () =>
        HttpResponse.json({
          data: {
            documentTemplates: {
              resumeTemplates: [],
              coverLetterLayouts: [],
              myResume: { source: 'unreadable', fileName: 'scan.pdf' },
              wordTemplate: null,
              designPrompt: '',
              rendererConfigured: true,
              rendererAvailable: true,
            },
          },
        }),
      ),
    );
    renderWithData(<MyResumeLook />);
    expect(await screen.findByRole('status')).toHaveTextContent(/so Classic is used/);
  });

  it('shows an error when reading again fails', async () => {
    myDesign.current = SAVED_DESIGN;
    server.use(
      api.mutation('ReadResumeLook', () =>
        HttpResponse.json({ errors: [{ message: 'Boom', extensions: { code: 'X' } }] }),
      ),
    );
    const user = userEvent.setup();
    renderWithData(<MyResumeLook />);
    await user.click(await screen.findByRole('button', { name: 'Read the look again' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });
});
