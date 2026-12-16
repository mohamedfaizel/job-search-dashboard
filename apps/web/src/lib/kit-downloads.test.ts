import { act, renderHook } from '@testing-library/react';
import { downloadKitPdfs, useAlsoDownload } from './kit-downloads';

describe('kit downloads', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('downloads each kit’s two PDFs one after another', () => {
    vi.useFakeTimers();
    const hrefs: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      hrefs.push(this.href);
    });
    downloadKitPdfs(['a', 'b']);
    expect(hrefs).toHaveLength(1);
    vi.runAllTimers();
    expect(hrefs.map((h) => h.split('/job-resume/')[1])).toEqual([
      'a/resume.pdf',
      'a/cover-letter.pdf',
      'b/resume.pdf',
      'b/cover-letter.pdf',
    ]);
    // The helper links are gone again.
    expect(document.querySelectorAll('a[download]')).toHaveLength(0);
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
