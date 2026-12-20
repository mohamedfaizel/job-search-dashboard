import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { getDocumentAsync } from 'expo-document-picker';
import { fakeApi, profile } from '../../test/fakeApi';
import { renderApp } from '../../test/render';
import { ResumeScreen } from './ResumeScreen';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(() => Promise.resolve(true)) }));
jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));

const picked = {
  canceled: false,
  assets: [{ uri: 'file:///cv-new.pdf', name: 'cv-new.pdf', mimeType: 'application/pdf' }],
};

/** The address a request goes to, whether given as text, URL or Request. */
function hrefOf(input: string | URL | Request): string {
  if (typeof input === 'string') return input;
  return input instanceof URL ? input.href : input.url;
}

afterEach(() => {
  jest.restoreAllMocks();
  jest.mocked(getDocumentAsync).mockReset();
});

const TEMPLATE = { language: 'en', text: 'Dear {company}', savedAt: null };

/**
 * The Resume screen's answers. Uploads are plain HTTP, not GraphQL: the fake answers them with
 * the profile the upload returns.
 */
function resume(over: Parameters<typeof fakeApi>[0] = {}, uploadAnswer?: object) {
  const calls = fakeApi({
    MyProfile: () => ({ data: { myProfile: profile() } }),
    CoverLetterTemplate: () => ({ data: { coverLetterTemplate: TEMPLATE } }),
    ...over,
  });
  const graphql = jest.mocked(globalThis.fetch).getMockImplementation()!;
  const uploads: { url: string; body: FormData }[] = [];
  jest.mocked(globalThis.fetch).mockImplementation((url, init) => {
    if (hrefOf(url).includes('/profile/resume')) {
      uploads.push({ url: url as string, body: init?.body as FormData });
      return Promise.resolve(
        new Response(
          JSON.stringify(
            uploadAnswer ??
              profile({
                resumeFileName: 'cv-new.pdf',
                resumeText: 'Cut cloud costs by 30% in 6 months',
              }),
          ),
          {
            status: uploadAnswer ? 400 : 200,
            headers: { 'Content-Type': 'application/json' },
          },
        ),
      );
    }
    return graphql(url, init);
  });
  return { calls, uploads };
}

describe('ResumeScreen', () => {
  it('uploads a new file picked on the phone', async () => {
    jest.mocked(getDocumentAsync).mockResolvedValue(picked as never);
    const { uploads } = resume();
    await renderApp(<ResumeScreen />);
    expect(await screen.findByText('Your resume: cv.pdf')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Upload a new file' }));
    expect(await screen.findByText(/Uploaded\. Empty profile fields/)).toBeOnTheScreen();
    // The new file name comes from the profile refetch after the upload, which can land later.
    expect(await screen.findByText('Your resume: cv-new.pdf')).toBeOnTheScreen();
    expect(uploads[0]?.url).toMatch(/\/profile\/resume$/);
    // Lines with numbers are offered as achievements right away.
    expect(screen.getByText('Save these to your achievements?')).toBeOnTheScreen();
    expect(
      screen.getByRole('checkbox', { name: 'Cut cloud costs by 30% in 6 months' }),
    ).toBeChecked();
  });

  it('does nothing when you close the picker, and shows a refused upload', async () => {
    jest.mocked(getDocumentAsync).mockResolvedValueOnce({ canceled: true, assets: null } as never);
    const { uploads } = resume({}, { message: 'That file is too big.' });
    await renderApp(<ResumeScreen />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Upload a new file' }));
    await waitFor(() => {
      expect(getDocumentAsync).toHaveBeenCalled();
    });
    expect(uploads).toEqual([]);

    jest.mocked(getDocumentAsync).mockResolvedValueOnce({
      canceled: false,
      assets: [{ uri: 'file:///x.docx', name: 'x.docx' }],
    } as never);
    await fireEvent.press(screen.getByRole('button', { name: 'Upload a new file' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/too big/);
  });

  it('adds a resume in another language and removes one', async () => {
    jest.mocked(getDocumentAsync).mockResolvedValue(picked as never);
    const de = { language: 'de', text: 'x', fileName: null, updatedAt: '2026-12-01T08:00:00.000Z' };
    const { calls, uploads } = resume({
      MyProfile: () => ({ data: { myProfile: profile({ otherResumes: [de] }) } }),
      DeleteLanguageResume: () => ({ data: { deleteLanguageResume: profile() } }),
    });
    await renderApp(<ResumeScreen />);
    expect(await screen.findByText('German · pasted')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Remove the German resume' }));
    await waitFor(() => {
      expect(calls).toContainEqual({
        operation: 'DeleteLanguageResume',
        variables: { language: 'de' },
      });
    });
    await fireEvent.press(screen.getByRole('radio', { name: 'Spanish' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Upload Spanish resume' }));
    await waitFor(() => {
      expect(uploads[0]?.url).toMatch(/\/profile\/resume\/es$/);
    });
  });

  it('hides Add a language when every language has a resume', async () => {
    const all = ['de', 'fr', 'es', 'it', 'nl', 'pt', 'pl'].map((language) => ({
      language,
      text: 'x',
      fileName: `${language}.pdf`,
      updatedAt: '2026-12-01T08:00:00.000Z',
    }));
    resume({ MyProfile: () => ({ data: { myProfile: profile({ otherResumes: all }) } }) });
    await renderApp(<ResumeScreen />);
    expect(await screen.findByText('Polish · pl.pdf')).toBeOnTheScreen();
    expect(screen.queryByText('Add a language')).not.toBeOnTheScreen();
  });

  it('saves the cover letter template', async () => {
    const { calls } = resume({
      SaveCoverLetterTemplate: ({ text }) => ({
        data: { saveCoverLetterTemplate: { ...TEMPLATE, text, savedAt: '2026-12-13T10:00:00Z' } },
      }),
    });
    await renderApp(<ResumeScreen />);
    const box = await screen.findByLabelText('Cover letter template');
    expect(box).toHaveDisplayValue('Dear {company}');
    expect(screen.getByRole('button', { name: 'Save template' })).toBeDisabled();
    await fireEvent.changeText(box, 'Hello {company}');
    await fireEvent.press(screen.getByRole('button', { name: 'Save template' }));
    expect(await screen.findByText('Saved.')).toBeOnTheScreen();
    expect(calls).toContainEqual({
      operation: 'SaveCoverLetterTemplate',
      variables: { language: 'en', text: 'Hello {company}' },
    });
  });

  it('shows the errors when the profile or template could not load', async () => {
    resume({ MyProfile: () => ({ errors: [{ message: 'Server is down.' }] }) });
    await renderApp(<ResumeScreen />);
    expect(await screen.findByText(/Server is down/)).toBeOnTheScreen();
  });

  it('shows a failed template save', async () => {
    resume({ SaveCoverLetterTemplate: () => ({ errors: [{ message: 'Too long.' }] }) });
    await renderApp(<ResumeScreen />);
    await fireEvent.changeText(await screen.findByLabelText('Cover letter template'), 'x');
    await fireEvent.press(screen.getByRole('button', { name: 'Save template' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Too long/);
  });
});
