import { shareAsync } from 'expo-sharing';
import { fakeApi } from '../test/fakeApi';
import { fakeFiles } from '../test/fakeFileSystem';
import { savePdf, sharePdf, uploadable } from './files';

jest.mock('expo-sharing', () => ({ shareAsync: jest.fn(() => Promise.resolve()) }));

afterEach(() => {
  jest.restoreAllMocks();
  fakeFiles.clear();
});

describe('files', () => {
  it('copies a picked file under its own name, as an Expo File', () => {
    fakeFiles.set('file:///picked/abc', 'pdf bytes');
    const file = uploadable('file:///picked/abc', 'cv.pdf');
    expect(file.name).toBe('cv.pdf');
    expect(fakeFiles.get('file:///cache/uploads/cv.pdf')).toBe('pdf bytes');
    // Picking the same name again replaces the old copy.
    fakeFiles.set('file:///picked/def', 'new bytes');
    uploadable('file:///picked/def', 'cv.pdf');
    expect(fakeFiles.get('file:///cache/uploads/cv.pdf')).toBe('new bytes');
  });

  it('saves a PDF per version and shares it', async () => {
    fakeApi({});
    const uri = await savePdf('http://api/resume.pdf', 'resume.pdf', '2026-12-15T10:00');
    expect(uri).toBe('file:///cache/pdf-2026-12-15T10_00/resume.pdf');
    expect(fakeFiles.get(uri)).toEqual(new Uint8Array([37, 80, 68, 70]));
    await sharePdf(uri, 'Resume');
    expect(shareAsync).toHaveBeenCalledWith(
      uri,
      expect.objectContaining({ dialogTitle: 'Resume' }),
    );
  });

  it('fails when the API says no', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('', { status: 404 }));
    await expect(savePdf('http://api/x.pdf', 'x.pdf')).rejects.toThrow('PDF failed (404)');
  });
});
