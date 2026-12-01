import {
  bookmarkletFor,
  forgetGetItNow,
  readSentPage,
  recentGetItNow,
  rememberGetItNow,
} from './jobHunterButton';

describe('the "+ Job Hunter" bookmark', () => {
  it('opens our page with what the job page shows', () => {
    const code = bookmarkletFor('https://jobs.example.com');
    expect(code.startsWith('javascript:(function(){')).toBe(true);
    expect(code).toContain('"https://jobs.example.com/add-from-page#"');
    expect(code).toContain('application/ld+json');
  });

  it("also sends the page's heading, company and place for the free reading", () => {
    // jsdom has no innerText; the page's text is enough here.
    Object.defineProperty(HTMLElement.prototype, 'innerText', {
      configurable: true,
      get(this: HTMLElement) {
        return this.textContent;
      },
    });
    document.title = 'Data Analyst - Indeed.com';
    document.body.innerHTML =
      '<h1> Data Analyst </h1><div data-testid="inlineHeader-companyName">Nordlicht GmbH</div><div data-testid="job-location">Hamburg</div>';
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    // Runs the bookmark's own code, as the browser would.
    // eslint-disable-next-line @typescript-eslint/no-implied-eval
    const run = new Function(bookmarkletFor('https://jobs.example.com').slice(11)) as () => void;
    run();
    const sent = readSentPage(String(open.mock.calls[0]?.[0]).split('#')[1] ?? '');
    expect(sent).toMatchObject({
      title: 'Data Analyst - Indeed.com',
      heading: 'Data Analyst',
      company: 'Nordlicht GmbH',
      place: 'Hamburg',
    });
    open.mockRestore();
    document.body.innerHTML = '';
  });

  it('reads back what it sent, and nothing broken', () => {
    const hash = `#${encodeURIComponent(
      JSON.stringify({ u: 'https://x.example/1', t: 'Job', x: 'Text', j: ['{}', 5] }),
    )}`;
    expect(readSentPage(hash)).toEqual({
      url: 'https://x.example/1',
      title: 'Job',
      text: 'Text',
      jsonLd: ['{}'],
    });
    const newer = `#${encodeURIComponent(
      JSON.stringify({
        u: 'https://x.example/1',
        t: 'Job',
        x: '',
        j: [],
        h: 'Job',
        c: '',
        l: 'Kiel',
      }),
    )}`;
    expect(readSentPage(newer)).toEqual({
      url: 'https://x.example/1',
      title: 'Job',
      text: '',
      jsonLd: [],
      heading: 'Job',
      place: 'Kiel',
    });
    expect(readSentPage('')).toBeNull();
    expect(readSentPage('#%7Bbroken')).toBeNull();
    expect(readSentPage(`#${encodeURIComponent('{"u":"javascript:alert(1)"}')}`)).toBeNull();
  });

  it('remembers a "Get it now" press for half an hour', () => {
    rememberGetItNow('job-1', 1000);
    expect(recentGetItNow(1000 + 29 * 60 * 1000)).toBe('job-1');
    expect(recentGetItNow(1000 + 31 * 60 * 1000)).toBeNull();
    forgetGetItNow();
    expect(recentGetItNow(1000)).toBeNull();
  });
});
