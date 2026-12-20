import { act, renderHook } from '@testing-library/react';
import {
  downloadKitPdfs,
  downloadQueueZip,
  fileNameOf,
  saveFiles,
  useAlsoDownload,
} from './kit-downloads';

/** Fakes the API: each link answers with a file, or a 404 when `missing` names it. */
function fakeApi(missing: string[] = []) {
  const asked: string[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
    const url = input instanceof Request ? input.url : input.toString();
    asked.push(url);
    if (missing.some((part) => url.includes(part))) {
      return Promise.resolve(new Response('no', { status: 404 }));
    }
    const name = url.split('/').pop() ?? 'x';
    return Promise.resolve(
      new Response('%PDF', {
        headers: { 'Content-Disposition': `attachment; filename*=UTF-8''Mine%20${name}` },
      }),
    );
  });
  const saved: string[] = [];
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    saved.push(this.download);
  });
  URL.createObjectURL = vi.fn(() => 'blob:x');
  URL.revokeObjectURL = vi.fn();
  return { asked, saved };
}

describe('kit downloads', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads the resume first, then the cover letter, so neither cancels the other', async () => {
    const { asked, saved } = fakeApi();
    expect(await downloadKitPdfs('a')).toBe(2);
    expect(asked.map((u) => u.split('/job-resume/')[1])).toEqual([
      'a/resume.pdf',
      'a/cover-letter.pdf',
    ]);
    expect(saved).toEqual(['Mine resume.pdf', 'Mine cover-letter.pdf']);
    // The helper links are gone again.
    expect(document.querySelectorAll('a[download]')).toHaveLength(0);
  });

  it('still saves the other files when one fails', async () => {
    const { saved } = fakeApi(['cover-letter']);
    expect(await saveFiles(['https://api/x/resume.pdf', 'https://api/x/cover-letter.pdf'])).toBe(1);
    expect(saved).toEqual(['Mine resume.pdf']);
  });

  it('keeps going when the network is down', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
    expect(await saveFiles(['https://api/x/resume.pdf'])).toBe(0);
  });

  it('downloads the whole queue as one ZIP', async () => {
    const { asked } = fakeApi();
    expect(await downloadQueueZip()).toBe(true);
    expect(asked[0]).toMatch(/\/job-resume\/queue\.zip$/);
  });

  it('reads the file name the API gave, else the end of the link', () => {
    expect(fileNameOf("attachment; filename*=UTF-8''Lebenslauf%20M%C3%BCller.pdf", 'u')).toBe(
      'Lebenslauf Müller.pdf',
    );
    expect(fileNameOf('attachment; filename="plain.pdf"', 'u')).toBe('plain.pdf');
    expect(fileNameOf(null, 'https://api/job-resume/a/resume.pdf')).toBe('resume.pdf');
  });

  it('stays ticked when this browser can’t keep the choice', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('private');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('private');
    });
    const { result } = renderHook(() => useAlsoDownload());
    expect(result.current[0]).toBe(true);
    act(() => {
      result.current[1](false);
    });
    expect(result.current[0]).toBe(false);
  });
});
