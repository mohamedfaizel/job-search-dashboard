import type { DocumentStyle } from '@jobsearch/data';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { shareAsync } from 'expo-sharing';
import { fakeApi, profile } from '../../test/fakeApi';
import { pickFromMenu } from '../../test/menu';
import { renderApp } from '../../test/render';
import { ResumeScreen } from './ResumeScreen';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('expo-sharing', () => ({ shareAsync: jest.fn(() => Promise.resolve()) }));
jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));

afterEach(() => {
  jest.restoreAllMocks();
});

const STYLE = {
  resumeTemplate: 'classic',
  coverLetterLayout: 'auto',
  accentColor: '1F4E79',
  font: 'auto',
  showPhoto: false,
  hasPhoto: false,
  picked: true,
  myDesign: null,
  fontSize: null,
  margin: null,
  lineSpacing: 1,
  compact: false,
  skillsStyle: 'index',
  skillsBold: true,
  headingStyle: 'auto',
  datesSide: 'right',
  bulletStyle: 'dot',
} as unknown as DocumentStyle;

const DOC = {
  name: 'Ada Lovelace',
  headline: 'Data engineer',
  contact: [],
  sections: [
    {
      id: 's1',
      title: 'Experience',
      hidden: false,
      blocks: [
        {
          id: 'b1',
          kind: 'entry',
          title: 'Engineer',
          org: 'Acme',
          meta: '',
          bullets: ['Built ETL', 'Ran Kafka'],
          lines: [],
        },
        { id: 'b2', kind: 'bullets', items: ['Mentored'] },
      ],
    },
    { id: 's2', title: 'Hobbies', hidden: true, blocks: [] },
  ],
};

const DESIGN = {
  font: 'serif',
  accent: '1E3A5F',
  nameSize: 'large',
  nameStyle: 'bold',
  nameColour: 'accent',
  align: 'left',
  headingStyle: 'rule',
  headingCase: 'upper',
  headingColour: 'accent',
  dates: 'right',
  companyFirst: false,
  density: 'normal',
  skillsFirst: false,
  photo: false,
  twoColumns: false,
  fontName: 'Times',
  fontId: null,
};

function api(over: Parameters<typeof fakeApi>[0] = {}, source = 'none') {
  return fakeApi({
    MyProfile: () => ({ data: { myProfile: profile() } }),
    CoverLetterTemplate: () => ({
      data: { coverLetterTemplate: { language: 'en', text: 'Dear {company}', savedAt: null } },
    }),
    ResumeBuild: () => ({
      data: {
        resumeBuild: {
          language: 'en',
          doc: JSON.stringify(DOC),
          outOfDate: true,
          languages: ['en'],
          profileLanguages: ['en'],
          maxPages: 2,
          savedAt: null,
        },
      },
    }),
    DocumentStyle: () => ({ data: { documentStyle: STYLE } }),
    DocumentTemplates: () => ({
      data: {
        documentTemplates: {
          resumeTemplates: [
            { id: 'resume', name: 'My resume', description: '', fontName: 'Pagella' },
            { id: 'classic', name: 'Classic', description: '', fontName: 'Pagella' },
            { id: 'sharp', name: 'Sharp', description: '', fontName: 'Heros' },
          ],
          myResume: { source, fileName: source === 'none' ? null : 'ada.pdf' },
          coverLetterLayouts: [],
          wordTemplate: null,
          designPrompt: '',
          rendererConfigured: true,
          rendererAvailable: true,
        },
      },
    }),
    ...over,
  });
}

describe('Resume tab', () => {
  it('shows the sections at a glance in Content', async () => {
    api();
    await renderApp(<ResumeScreen />);
    expect(await screen.findByText('Ada Lovelace')).toBeOnTheScreen();
    expect(screen.getByText('Experience')).toBeOnTheScreen();
    expect(screen.getByText('1 entry · 3 points')).toBeOnTheScreen();
    expect(screen.getByText('Hidden')).toBeOnTheScreen();
    expect(screen.getByText(/^Your uploaded file changed/)).toBeOnTheScreen();
  });

  it('changes the look and shows the PDF live, to share', async () => {
    const calls = api({
      UpdateDocumentStyle: (v) => ({
        data: { updateDocumentStyle: { ...STYLE, ...(v['input'] as object) } },
      }),
    });
    await renderApp(<ResumeScreen />);
    await screen.findByText('Ada Lovelace');
    await pickFromMenu('Resume', '2 Look');
    expect(await screen.findByTestId('pdf')).toBeOnTheScreen();
    expect(await screen.findByText(/^2 pages/)).toBeOnTheScreen();
    await pickFromMenu('Template', 'Sharp');
    await fireEvent.press(screen.getByRole('radio', { name: 'Teal' }));
    await pickFromMenu('Font', 'Roboto');
    await fireEvent.press(screen.getByRole('radio', { name: '11 pt' }));
    await waitFor(() => {
      expect(calls).toContainEqual({
        operation: 'UpdateDocumentStyle',
        variables: {
          input: expect.objectContaining({
            resumeTemplate: 'sharp',
            accentColor: '0E7C66',
            font: 'roboto',
            fontSize: 11,
          }) as object,
        },
      });
    });
    // Each saved change fetches the PDF again.
    await waitFor(() => {
      expect(calls.filter((c) => c.operation === 'GET').length).toBeGreaterThan(1);
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Save or share' }));
    expect(shareAsync).toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Full screen' }));
    expect(screen.getAllByTestId('pdf')).toHaveLength(2);
    await fireEvent.press(screen.getByRole('button', { name: 'Close full screen' }));
    expect(screen.getAllByTestId('pdf')).toHaveLength(1);
  });

  it('shows a refused change', async () => {
    api({
      UpdateDocumentStyle: () => ({ errors: [{ message: 'Not saved.' }] }),
    });
    await renderApp(<ResumeScreen />);
    await screen.findByText('Ada Lovelace');
    await pickFromMenu('Resume', '2 Look');
    await screen.findByTestId('pdf');
    await pickFromMenu('Font', 'Roboto');
    expect(await screen.findByText(/Not saved/)).toBeOnTheScreen();
  });

  it('puts My resume first and uses the colour and font read from your PDF', async () => {
    const calls = api(
      {
        DocumentStyle: () => ({
          data: { documentStyle: { ...STYLE, resumeTemplate: 'resume', myDesign: DESIGN } },
        }),
        UpdateDocumentStyle: (v) => ({
          data: { updateDocumentStyle: { ...STYLE, ...(v['input'] as object), myDesign: DESIGN } },
        }),
      },
      'pdf',
    );
    await renderApp(<ResumeScreen />);
    await screen.findByText('Ada Lovelace');
    await pickFromMenu('Resume', '2 Look');
    expect(await screen.findByText('My resume (default)')).toBeOnTheScreen();
    expect(screen.getByText('As in my resume · Pagella, like Times')).toBeOnTheScreen();
    const colours = screen.getAllByRole('radio');
    expect(colours[0]).toHaveProp('accessibilityLabel', 'From my resume');
    expect(screen.getByRole('radio', { name: 'From my resume' })).toBeChecked();

    await fireEvent.press(screen.getByRole('radio', { name: 'Burgundy' }));
    await waitFor(() => {
      expect(calls).toContainEqual({
        operation: 'UpdateDocumentStyle',
        variables: {
          input: expect.objectContaining({
            resumeTemplate: 'resume',
            accentColor: '1F4E79',
            designAccent: '7C2D12',
          }) as object,
        },
      });
    });
    // Another template names its own type.
    await pickFromMenu('Template', 'Sharp');
    expect(await screen.findByText('Same as template · Heros')).toBeOnTheScreen();
  });
});
